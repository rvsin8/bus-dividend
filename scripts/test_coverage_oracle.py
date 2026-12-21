from datetime import date
from decimal import Decimal as D
import unittest

from coverage_oracle import calendar_window, comparison, prior_year


class WindowProofTests(unittest.TestCase):
    def test_month_rollover_and_year_match(self):
        self.assertEqual(calendar_window(date(2025, 11, 30), 1), ["2025-12", "2026-01", "2026-02"])
        self.assertEqual(prior_year(["2025-12", "2026-01"]), ["2024-12", "2025-01"])

    def test_unavailable_month_cannot_be_a_zero_or_a_partial_speed(self):
        values = {("A", "2024-05"): [(D(12), D(2))], ("A", "2024-06"): [(D(10), D(2))]}
        result = comparison(values, "A", ["2024-04", "2024-05"], ["2024-06"])
        self.assertIsNone(result["before"]["speed"])
        self.assertIsNone(result["rawChangePct"])
        self.assertEqual(result["after"]["speed"], 5.0)

    def test_total_rate_uses_work_per_service_hour(self):
        values = {("A", "2024-05"): [(D(9), D(1)), (D(18), D(3))],
                  ("A", "2024-06"): [(D(16), D(2))]}
        result = comparison(values, "A", ["2024-05"], ["2024-06"])
        self.assertEqual(result["before"]["speed"], 27/4)
        self.assertEqual(result["rawChangePct"], 100 * (8 - 6.75) / 6.75)


if __name__ == "__main__":
    unittest.main()
