"""Run: python -m unittest skills/site-seo-audit/scripts/gsc_report_test.py   (no network, no google-auth)"""
import datetime as dt
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("gsc_report", Path(__file__).with_name("gsc-report.py"))
gsc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gsc)


class Answer:
    def __init__(self, data, status=200):
        self.data, self.status_code, self.text = data, status, str(data)

    def json(self):
        return self.data


class Session:
    def __init__(self, *answers):
        self.answers, self.calls = list(answers), []

    def post(self, url, json, timeout):
        self.calls.append((url, json))
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


def rows(count):
    return {"rows": [{"keys": [f"https://e.com/{i}"], "clicks": 1, "impressions": 2, "ctr": 0.5, "position": 3.14} for i in range(count)]}


class GscReport(unittest.TestCase):
    def test_range_ends_when_figures_are_final(self):
        self.assertEqual(gsc.date_range(7, dt.date(2026, 12, 17)), ("2026-12-08", "2026-12-14"))

    def test_country_is_sent_in_lower_case(self):
        body = gsc.build_query("page", "a", "b", "POL", None)
        self.assertEqual(body["dimensionFilterGroups"][0]["filters"][0]["expression"], "pol")
        self.assertNotIn("dimensionFilterGroups", gsc.build_query("page", "a", "b", None, None))

    def test_reads_every_page_of_rows_and_encodes_the_property(self):
        session = Session(Answer(rows(gsc.ROWS)), Answer(rows(2)))
        result = gsc.fetch_rows(session, "sc-domain:e.com", "page", {})
        self.assertEqual(len(result), gsc.ROWS + 2)
        self.assertIn("/sc-domain%3Ae.com/", session.calls[0][0])
        self.assertEqual(session.calls[1][1]["startRow"], gsc.ROWS)

    def test_inspection_shows_when_google_chose_another_canonical(self):
        answer = {"inspectionResult": {"indexStatusResult": {"verdict": "NEUTRAL", "googleCanonical": "https://e.com/b", "userCanonical": "https://e.com/a"}}}
        self.assertTrue(gsc.summarise_inspection("https://e.com/a", answer)["canonicalDiffers"])
        self.assertFalse(gsc.summarise_inspection("https://e.com/a", {})["canonicalDiffers"])

    def test_inspection_keeps_its_rows_when_the_quota_ends(self):
        session = Session(Answer({}), Answer({}, 429))
        result, failed = gsc.inspect(session, "sc-domain:e.com", ["a", "b", "c"], pause=0)
        self.assertEqual((len(result), failed, len(session.calls)), (1, 2, 2))

    def test_a_timeout_costs_one_url_not_the_run(self):
        session = Session(Answer({}), TimeoutError(), Answer({}))
        result, failed = gsc.inspect(session, "p", ["a", "b", "c"], pause=0)
        self.assertEqual((len(result), failed), (2, 1))

    def test_one_foreign_url_does_not_stop_the_run(self):
        session = Session(Answer({}, 403), Answer({}), Answer({}, 403), Answer({}))
        result, failed = gsc.inspect(session, "p", ["x", "a", "y", "b"], pause=0)
        self.assertEqual((len(result), failed), (2, 2))

    def test_no_access_exits_with_2(self):
        with self.assertRaises(SystemExit) as caught:
            gsc.inspect(Session(Answer({"error": {"message": "no"}}, 403)), "p", ["a"], pause=0)
        self.assertEqual(caught.exception.code, 2)

    def test_two_letter_country_is_refused(self):
        with self.assertRaises(SystemExit) as caught:
            gsc.parse_args(["pages", "sc-domain:e.com", "--country", "pl"])
        self.assertEqual(caught.exception.code, 2)


if __name__ == "__main__":
    unittest.main()
