import unittest
from main import analyse, forecast, Bill, Item
from datetime import datetime, timedelta, timezone


def bill(days_ago=0, total=1200, names=("Tea",)):
    day = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
    return Bill(day=str(day - timedelta(days=days_ago)), total=total, tax=100,
                channel="Cash", actor="counter",
                items=[Item(name=n, price=600, qty=2, cost=400) for n in names])


class TestAnalytics(unittest.TestCase):
    def test_gross_margin(self):
        self.assertEqual(analyse([bill()])["margin"], 300)

    def test_constant(self):
        self.assertEqual(forecast([1200]*40), (1200, 0))

    def test_insufficient_data(self):
        self.assertEqual(forecast([100]), (None, None))

    def test_empty(self):
        self.assertEqual(len(analyse([])["chart"]), 30)

    def test_window(self):
        result = analyse([bill(29), bill(30), bill(366)])
        self.assertEqual(result["units"]["Tea"], 2)
        self.assertEqual(result["channels"]["Cash"], 2400)

    def test_weighted_average(self):
        self.assertEqual(analyse([bill(), bill(), bill(1, 3000)])["average"], 1800)

    def test_pair(self):
        result = analyse([bill(names=("Tea", "Milk", "Tea"))])
        self.assertEqual(result["pairs"], [(("Milk", "Tea"), 1)])

    def test_growth(self):
        self.assertIsNone(analyse([bill()])["growth"])
        self.assertEqual(analyse([bill(7), bill(0, 1800)])["growth"], 50)

    def test_holdout(self):
        rows = [bill(i) for i in range(1, 23)]
        result = analyse(rows + [bill(0, 999999)])
        self.assertEqual((result["expected"], result["baseline"]), (1200, 0))

    def test_stable_rankings(self):
        rows = [bill(names=(name, "Milk")) for name in "GFEDCBA"]
        first, second = analyse(rows), analyse(rows[::-1])
        for key in ("leaders", "pairs"):
            self.assertEqual(first[key], second[key])
            self.assertEqual(len(first[key]), 5)
        self.assertEqual(first["leaders"][0], ("Milk", 14))

    def test_invalid_receipts(self):
        for fields in [{"day": "2026-02-30"}, {"items": []}, {"tax": 1201},
                       {"items": bill().items * 51}]:
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                Bill.model_validate({**bill().model_dump(), **fields})

    def test_basket_statistics(self):
        self.assertIsNone(analyse([])["medianBillPaise"])
        self.assertIsNone(analyse([])["busiestDay"])
        rows = [bill(), bill(), bill(1, 50000), bill(366, 100000)]
        result = analyse(rows)
        self.assertEqual(result["medianBillPaise"], 1200)
        self.assertEqual(result["busiestDay"], {"day": rows[0].day, "orders": 2})
