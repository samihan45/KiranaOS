from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from itertools import combinations
from statistics import median
from fastapi import FastAPI
from pydantic import BaseModel, Field, field_validator, model_validator
from sklearn.ensemble import RandomForestRegressor, IsolationForest
from sklearn.cluster import KMeans
from threadpoolctl import threadpool_limits

app = FastAPI(title="KiranaOS retail analytics")


class Item(BaseModel):
    name: str
    price: int = Field(gt=0)
    qty: int = Field(gt=0)
    cost: int = Field(ge=0)


class Bill(BaseModel):
    day: str
    total: int = Field(ge=0)
    tax: int = Field(ge=0)
    actor: str
    channel: str
    items: list[Item] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def validate_tax(self):
        if self.tax > self.total:
            raise ValueError("Included tax cannot exceed the bill total")
        return self

    @field_validator("day")
    @classmethod
    def validate_day(cls, value: str) -> str:
        if date.fromisoformat(value).isoformat() != value:
            raise ValueError("Use YYYY-MM-DD")
        return value


def forecast(y):
    # Backtest on the last week, then refit for the next day.
    if len(y) < 21:
        return None, None
    if min(y) == max(y):
        return y[0], 0
    features = [[i % 7, y[i-1], y[i-7], sum(y[i-7:i])/7]
                for i in range(7, len(y)+1)]
    model = RandomForestRegressor(n_estimators=40, random_state=42)
    model.fit(features[:-8], y[7:-7])
    error = abs(model.predict(features[-8:-1])-y[-7:]).mean()
    model.fit(features[:-1], y[7:])
    return round(model.predict(features[-1:])[0]), round(error)


def ranked(counts: Counter, limit: int = 5):
    """Break equal sales counts alphabetically, independent of receipt order."""
    return sorted(counts.items(), key=lambda entry: (-entry[1], entry[0]))[:limit]


@app.post("/analyse")
def analyse(rows: list[Bill]):
    daily, units, pairs, channels = Counter(), Counter(), Counter(), Counter()
    buyers = defaultdict(lambda: [0, 0])
    margin = 0
    today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
    days = [str(today-timedelta(days=i)) for i in reversed(range(366))]
    totals = []
    volume = Counter()
    window = set(days)
    for bill in rows:
        if bill.day not in window:
            continue
        totals.append(bill.total)
        volume[bill.day] += 1
        daily[bill.day] += bill.total
        channels[bill.channel] += bill.total
        margin += bill.total-bill.tax
        if bill.channel == "COD":
            buyers[bill.actor][0] += 1
            buyers[bill.actor][1] += bill.total/10000
        pairs.update(combinations(sorted({i.name for i in bill.items}), 2))
        for item in bill.items:
            margin -= item.cost*item.qty
            if bill.day >= days[-30]:
                units[item.name] += item.qty
    first = min(daily, default=days[-1])
    series = [daily[d] for d in days[:-1] if d >= first]
    segments, anomalies = [], []
    with threadpool_limits(limits=1):
        if len(set(map(tuple, buyers.values()))) >= 3:
            model = KMeans(n_clusters=3, random_state=42, n_init=5).fit(sorted(buyers.values()))
            segments = sorted([round(x[1]*100) for x in model.cluster_centers_])
        if len(series) >= 30:
            flags = IsolationForest(random_state=42, contamination=0.03).fit_predict([[v] for v in series])
            anomalies = [d for d, flag in zip(days[-len(series)-1:-1], flags) if flag < 0]
        expected, mae = forecast(series)
    baseline = (round(sum(abs(a-b) for a, b in zip(series[-7:], series[-14:-7])) / 7)
                if expected is not None else None)
    current = sum(daily[d] for d in days[-7:])
    previous = sum(daily[d] for d in days[-14:-7])
    growth = round(100 * (current - previous) / previous, 1) if previous else None
    peak = max(volume, key=lambda day: (volume[day], day), default=None)
    return dict(busiestDay={"day": peak, "orders": volume[peak]} if peak else None,
                medianBillPaise=round(median(totals)) if totals else None,
                growth=growth, chart=[dict(day=d, orders=volume[d], sales=daily[d]/100) for d in days[-30:]],
                average=round(sum(daily.values()) / max(1, sum(volume.values()))),
                baseline=baseline, margin=margin, channels=channels, segments=segments, anomalies=anomalies,
                leaders=ranked(units), pairs=ranked(pairs), units=units, expected=expected, mae=mae)
