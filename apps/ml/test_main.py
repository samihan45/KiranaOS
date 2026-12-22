import unittest
from main import analyse, forecast


class TestAnalytics(unittest.TestCase):
    def test_constant(self):
        self.assertEqual(forecast([1200]*40), (1200, 0))

    def test_insufficient_data(self):
        self.assertEqual(forecast([100]), (None, None))

    def test_empty(self):
        self.assertEqual(len(analyse([])["chart"]), 30)
