#!/usr/bin/env python3
"""Validate Agent Skills structure and repository plugin manifests.

Uses only the Python standard library so it can run locally and in CI.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Dict, Iterable, List, Tuple

ROOT = Path(__file__).resolve().parents[1]
SKILLS_DIR = ROOT / "skills"
NAME_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
LINK_RE = re.compile(r"!?(?:\[[^\]]*\])\(([^)]+)\)")
FIELD_RE = re.compile(r"^([a-zA-Z0-9_-]+):[ \t]*(.*)$")


def parse_frontmatter(path: Path) -> Tuple[Dict[str, str], List[str]]:
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()
    errors: List[str] = []
    if not lines or lines[0].strip() != "---":
        return {}, ["missing YAML frontmatter opening delimiter"]

    try:
        end = next(i for i in range(1, len(lines)) if lines[i].strip() == "---")
    except StopIteration:
        return {}, ["missing YAML frontmatter closing delimiter"]

    fields: Dict[str, str] = {}
    for line in lines[1:end]:
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        match = FIELD_RE.match(line)
        if not match:
            # Nested YAML fields (for example metadata) are valid and ignored here.
            continue
        key, value = match.groups()
        value = value.strip()
        if value.startswith(("'", '"')) and value.endswith(value[0]):
            value = value[1:-1]
        fields[key] = value
    return fields, errors


def local_link_target(raw: str) -> str | None:
    target = raw.strip().split()[0].strip("<>")
    if not target or target.startswith(("http://", "https://", "mailto:", "data:", "#")):
        return None
    target = target.split("#", 1)[0].split("?", 1)[0]
    return target or None


def validate_skill(skill_dir: Path) -> List[str]:
    errors: List[str] = []
    skill_file = skill_dir / "SKILL.md"
    if not skill_file.is_file():
        return [f"{skill_dir.relative_to(ROOT)}: missing SKILL.md"]

    fields, parse_errors = parse_frontmatter(skill_file)
    errors.extend(f"{skill_file.relative_to(ROOT)}: {item}" for item in parse_errors)

    name = fields.get("name", "")
    description = fields.get("description", "")
    if not name:
        errors.append(f"{skill_file.relative_to(ROOT)}: missing required 'name'")
    elif len(name) > 64 or not NAME_RE.fullmatch(name):
        errors.append(f"{skill_file.relative_to(ROOT)}: invalid skill name {name!r}")
    elif name != skill_dir.name:
        errors.append(
            f"{skill_file.relative_to(ROOT)}: name {name!r} does not match directory {skill_dir.name!r}"
        )

    if not description:
        errors.append(f"{skill_file.relative_to(ROOT)}: missing required 'description'")
    elif len(description) > 1024:
        errors.append(
            f"{skill_file.relative_to(ROOT)}: description is {len(description)} characters (max 1024)"
        )

    for markdown in skill_dir.rglob("*.md"):
        # Assets may be templates for generated output; their future links are
        # placeholders by design, not broken links in the skill's instructions.
        if markdown.relative_to(skill_dir).parts[0] == "assets":
            continue
        content = markdown.read_text(encoding="utf-8")
        for match in LINK_RE.finditer(content):
            target = local_link_target(match.group(1))
            if target is None:
                continue
            resolved = (markdown.parent / target).resolve()
            try:
                resolved.relative_to(skill_dir.resolve())
            except ValueError:
                errors.append(
                    f"{markdown.relative_to(ROOT)}: local link escapes skill directory: {target}"
                )
                continue
            if not resolved.exists():
                errors.append(
                    f"{markdown.relative_to(ROOT)}: broken local link: {target}"
                )
    return errors


def load_json(path: Path, errors: List[str]) -> dict:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(value, dict):
            errors.append(f"{path.relative_to(ROOT)}: top-level JSON value must be an object")
            return {}
        return value
    except FileNotFoundError:
        errors.append(f"{path.relative_to(ROOT)}: file not found")
    except json.JSONDecodeError as exc:
        errors.append(f"{path.relative_to(ROOT)}: invalid JSON: {exc}")
    return {}


def main() -> int:
    errors: List[str] = []
    if not SKILLS_DIR.is_dir():
        print("ERROR: skills/ directory not found", file=sys.stderr)
        return 1

    skill_dirs = sorted(p for p in SKILLS_DIR.iterdir() if p.is_dir())
    if not skill_dirs:
        errors.append("skills/: no skill directories found")
    for skill_dir in skill_dirs:
        errors.extend(validate_skill(skill_dir))

    portable = load_json(ROOT / "plugin.json", errors)
    if portable:
        if portable.get("name") != "spokospace-skills":
            errors.append("plugin.json: unexpected plugin name")
        if not portable.get("version"):
            errors.append("plugin.json: missing version")
        if not portable.get("description"):
            errors.append("plugin.json: missing description")

    marketplace = load_json(ROOT / ".agents/plugins/marketplace.json", errors)
    if marketplace:
        entries = marketplace.get("plugins")
        if not isinstance(entries, list) or not entries:
            errors.append(".agents/plugins/marketplace.json: plugins must be a non-empty array")
        else:
            match = next(
                (entry for entry in entries if entry.get("name") == portable.get("name")),
                None,
            )
            if match is None:
                errors.append(".agents/plugins/marketplace.json: portable plugin missing from marketplace")
            else:
                source = match.get("source", {})
                if source.get("source") != "local" or source.get("path") != "./":
                    errors.append(".agents/plugins/marketplace.json: expected local plugin source path './'")
                policy = match.get("policy", {})
                if not policy.get("installation") or not policy.get("authentication"):
                    errors.append(".agents/plugins/marketplace.json: plugin policy is incomplete")
                if not match.get("category"):
                    errors.append(".agents/plugins/marketplace.json: plugin category is required")

    claude = load_json(ROOT / ".claude-plugin/marketplace.json", errors)
    if claude:
        plugins = claude.get("plugins")
        if not isinstance(plugins, list) or not plugins:
            errors.append(".claude-plugin/marketplace.json: plugins must be a non-empty array")
        else:
            listed = set()
            for entry in plugins:
                for skill in entry.get("skills", []):
                    listed.add(Path(skill).name)
            for skill_dir in skill_dirs:
                if skill_dir.name not in listed:
                    errors.append(
                        f".claude-plugin/marketplace.json: skill {skill_dir.name!r} is not registered"
                    )

    if errors:
        print("Agent Skills validation failed:")
        for error in errors:
            print(f"- {error}")
        return 1

    print(f"Agent Skills validation passed: {len(skill_dirs)} skills, manifests valid.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
