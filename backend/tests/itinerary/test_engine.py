"""時刻の計算と変更（DBなし）。数値は設計資料 03-wires.md の例"""
import pytest

from app.services import itinerary_engine as engine
from conftest import visit


def three_days():
    """5/3〜5/5 の3件・3件・4件。①駅 ②市場 ③宿 ④湖畔 ⑤喫茶 ⑥受付 ⑦港 ⑧工房 ⑨展示 ⑩宿"""
    return [
        visit("駅", 1, "09:00", 30, 20), visit("市場", 1, "09:50", 60, 30), visit("宿1", 1, "11:20", 0),
        visit("湖畔", 2, "09:00", 30, 15), visit("喫茶", 2, "09:45", 60, 70, "bus"),
        visit("受付", 2, "12:10", 30, fixedStart=True),
        visit("港", 3, "09:00", 30, 30), visit("工房", 3, "10:00", 60, 20),
        visit("展示", 3, "11:20", 60, 20), visit("宿2", 3, "12:40", 0),
    ]


LEGS = {("湖畔", "受付"): 60, ("港", "喫茶"): 20, ("喫茶", "工房"): 30}


def legs(pairs):
    return [(LEGS[a["id"], b["id"]], "estimated") for a, b in pairs]


def change(spots, *changes, days=3, resolve=legs):
    before = engine.load_days(spots)
    after = engine.apply_changes(before, list(changes), days, lambda s: visit(s, 1, None, 45), resolve)
    return engine.compute_schedule(before, days), engine.compute_schedule(after, days), after


def rows(schedule):
    return {row["visit_id"]: row for day in schedule for row in day["visits"]}


def counts(schedule):
    return [len(day["visits"]) for day in schedule]


class TestMoveToAnotherDay:
    MOVE = {"type": "move", "visit_id": "喫茶", "day": 3, "before_visit_id": "工房"}

    def test_both_days_change_together(self):
        before, after, _ = change(three_days(), self.MOVE)
        old, new = rows(before), rows(after)
        assert (counts(before), counts(after)) == ([3, 3, 4], [3, 2, 5])
        assert (old["受付"]["arrival"], new["受付"]["arrival"]) == ("11:55", "10:30")
        assert (old["受付"]["start"], new["受付"]["start"]) == ("12:10", "12:10")
        assert (old["工房"]["arrival"], new["工房"]["arrival"]) == ("10:00", "11:20")
        assert [new[k]["number"] for k in ("受付", "港", "喫茶", "工房")] == [5, 6, 7, 8]

    def test_diff_reports_the_shift(self):
        before, after, _ = change(three_days(), self.MOVE)
        diff = {v["visit_id"]: v for v in engine.diff_schedules(before, after)["visits"]}
        assert diff["工房"]["shift_minutes"] == 80
        assert diff["喫茶"]["day"] == [2, 3] and diff["喫茶"]["number"] == [5, 7]
        assert "駅" not in diff

    def test_does_not_touch_the_original(self):
        spots = three_days()
        change(spots, self.MOVE)
        assert spots == three_days()

    def test_unknown_route_never_becomes_an_exact_time(self):
        _, after, days = change(three_days(), self.MOVE, resolve=None)
        new = rows(after)
        assert new["喫茶"]["arrival"] is None and new["喫茶"]["start"] is None
        assert new["工房"]["start"] is None and new["工房"]["end"] is None
        assert new["受付"]["start"] == "12:10"
        assert {"type": "arrival_unconfirmed"} in new["受付"]["issues"]
        saved = {v["id"]: v for v in engine.dump_days(days)}
        assert saved["工房"]["timeUncertain"] is True and "timeUncertain" not in saved["受付"]

    def test_moving_there_and_back_keeps_known_routes(self):
        back = {"type": "move", "visit_id": "喫茶", "day": 2, "after_visit_id": "湖畔"}
        before, after, _ = change(three_days(), self.MOVE, back, resolve=None)
        assert before == after

    def test_empty_day_starts_undecided(self):
        _, after, _ = change(three_days(), {"type": "move", "visit_id": "喫茶", "day": 4}, days=4, resolve=lambda p: [(60, "set")] * len(p))
        row = rows(after)["喫茶"]
        assert row["start"] is None and row["issues"] == [{"type": "start_undecided"}]

    def test_empty_day_with_a_start(self):
        _, after, _ = change(three_days(), {"type": "move", "visit_id": "喫茶", "day": 4, "start_time": "10:30"}, days=4, resolve=lambda p: [(60, "set")] * len(p))
        assert rows(after)["喫茶"]["start"] == "10:30"

    def test_emptied_day_is_kept(self):
        spots = [visit("a", 1, "09:00", 30), visit("b", 2, "09:00", 30)]
        _, after, _ = change(spots, {"type": "move", "visit_id": "b", "day": 1}, days=2, resolve=None)
        assert [d["day"] for d in after] == [1, 2] and counts(after) == [2, 0]

    def test_day_keeps_its_start_when_the_first_visit_leaves(self):
        spots = [visit("a", 1, "10:00", 30, 20), visit("b", 1, "10:50", 30), visit("c", 2, "09:00", 30)]
        _, after, _ = change(spots, {"type": "remove", "visit_id": "a"}, days=2)
        assert rows(after)["b"]["start"] == "10:00"

    @pytest.mark.parametrize("bad, message", [
        ({"type": "move", "visit_id": "受付", "day": 3}, "固定"),
        ({"type": "move", "visit_id": "喫茶", "day": 9}, "日目"),
        ({"type": "move", "visit_id": "喫茶", "day": 3, "before_visit_id": "湖畔"}, "目印"),
        ({"type": "remove", "visit_id": "無い"}, "見つかりません"),
        ({"type": "move", "visit_id": "喫茶", "day": 3, "after_visit_id": "港", "start_time": "10:00"}, "最初の予定"),
    ])
    def test_refuses(self, bad, message):
        with pytest.raises(engine.ItineraryError, match=message):
            change(three_days(), bad)


class TestStayFromActivities:
    """交流館 10:00 開始、買い物30分。工房まで 徒歩10＋待ち10＋移動30＝50分。工房の受付は12:10まで"""
    def spots(self):
        return [
            visit("交流館", 1, "10:00", 30, 50, activities=[{"name": "買い物", "minutes": 30}]),
            visit("工房", 1, "10:00", 60, deadline="12:10"),
        ]

    def run(self, activities, **extra):
        body = {"type": "set_stay", "visit_id": "交流館", "activities": activities, **extra}
        before, after, days = change(self.spots(), body, days=1)
        return rows(before), rows(after), days

    def test_adding_a_meal(self):
        before, after, _ = self.run([{"name": "買い物", "minutes": 30}, {"name": "食事", "minutes": 60}])
        assert before["工房"]["arrival"] == "11:20" and before["工房"]["issues"] == []
        assert after["交流館"]["stay_minutes"] == 90 and after["交流館"]["end"] == "11:30"
        assert after["工房"]["arrival"] == "12:20"
        assert after["工房"]["issues"] == [{"type": "late_for_deadline", "minutes": 10, "at_least": False}]

    def test_unknown_length_holds_back_the_next_arrival(self):
        _, after, _ = self.run([{"name": "食事", "minutes": 90}, {"name": "体験"}])
        assert after["交流館"]["stay_minutes"] == 90 and after["交流館"]["stay_confirmed"] is False
        assert after["交流館"]["end"] is None and after["工房"]["arrival"] is None
        assert after["工房"]["issues"] == [{"type": "late_for_deadline", "minutes": 10, "at_least": True}]

    def test_clearing_every_activity_keeps_the_stay(self):
        _, after, _ = self.run([])
        assert after["交流館"]["stay_minutes"] == 30 and after["交流館"]["activities"] == []

    def test_undecided_does_not_count_the_old_stay(self):
        _, after, days = self.run([], undecided=True)
        assert after["交流館"]["stay_minutes"] == 0 and after["交流館"]["stay_confirmed"] is False
        assert after["交流館"]["end"] is None and after["工房"]["arrival"] is None
        assert after["工房"]["issues"] == [{"type": "arrival_unconfirmed"}]
        _, again, _ = change(days[1], {"type": "set_stay", "visit_id": "交流館", "minutes": 45}, days=1)
        assert rows(again)["交流館"]["end"] == "10:45"

    def test_refuses_more_than_half_a_day(self):
        with pytest.raises(engine.ItineraryError, match="12時間"):
            self.run([{"name": "体験", "minutes": 700}, {"name": "食事", "minutes": 60}])

    def test_memo_only(self):
        _, _, days = change(self.spots(), {"type": "set_stay", "visit_id": "交流館", "memo": "窓側の席"}, days=1)
        assert days[1][0]["memo"] == "窓側の席" and days[1][0]["spot"]["durationMinutes"] == 30


class TestFixedStart:
    def spots(self):
        return [visit("a", 1, "09:00", 60, 30), visit("b", 1, "10:30", 60, 30), visit("c", 1, "12:00", 30)]

    def test_wait_then_leave_after_the_appointment(self):
        _, after, _ = change(self.spots(), {"type": "fix_start", "visit_id": "b", "start_time": "11:00"}, days=1)
        new = rows(after)
        assert (new["b"]["arrival"], new["b"]["start"]) == ("10:30", "11:00")
        assert new["c"]["start"] == "12:30" and new["b"]["issues"] == []

    def test_late_appointment_is_reported_and_not_moved(self):
        _, after, _ = change(self.spots(), {"type": "fix_start", "visit_id": "b", "start_time": "10:00"}, days=1)
        new = rows(after)
        assert new["b"]["start"] == "10:00"
        assert new["b"]["issues"] == [{"type": "late_for_fixed_start", "minutes": 30, "at_least": False}]
        assert new["c"]["arrival"] == "12:00"

    def test_unfix(self):
        fix = {"type": "fix_start", "visit_id": "b", "start_time": "11:00"}
        _, after, _ = change(self.spots(), fix, {**fix, "start_time": None}, days=1)
        assert rows(after)["b"]["start"] == "10:30"

    def test_set_the_start_of_the_day(self):
        body = {"type": "fix_start", "visit_id": "a", "start_time": "10:00", "fixed": False}
        _, after, _ = change(self.spots(), body, days=1)
        assert [r["start"] for r in after[0]["visits"]] == ["10:00", "11:30", "13:00"]
        assert not rows(after)["a"]["fixed_start"]

    def test_only_the_first_visit_can_have_a_loose_start(self):
        with pytest.raises(engine.ItineraryError):
            change(self.spots(), {"type": "fix_start", "visit_id": "b", "start_time": "10:00", "fixed": False}, days=1)

    def test_inserting_before_a_fixed_first_visit_leaves_the_start_open(self):
        spots = [visit("予約", 1, "12:10", 60, fixedStart=True)]
        _, after, _ = change(spots, {"type": "add", "spot_id": "散歩", "day": 1, "position": "first"}, days=1, resolve=None)
        first, second = after[0]["visits"]
        assert first["start"] is None and first["issues"] == [{"type": "start_undecided"}]
        assert second["start"] == "12:10"


class TestMidnight:
    def spots(self, stay):
        return [visit("夜市", 1, "23:30", stay), visit("朝の受付", 2, "00:45", 30, fixedStart=True)]

    def schedule(self, stay):
        return engine.compute_schedule(engine.load_days(self.spots(stay)), 2)

    def test_ending_exactly_at_midnight_does_not_continue(self):
        first, second = self.schedule(30)
        assert first["visits"][0]["end"] == "24:00"
        assert second["continued_from"] is None and second["visits"][0]["issues"] == []

    def test_crossing_midnight_stays_one_visit(self):
        first, second = self.schedule(90)
        assert (first["visits"][0]["start"], first["visits"][0]["end"]) == ("23:30", "25:00")
        assert second["continued_from"] == {"visit_id": "夜市", "until": "01:00", "at_least": False}
        assert sum(len(d["visits"]) for d in (first, second)) == 2
        assert second["visits"][0]["issues"] == [
            {"type": "overlaps_previous_day", "visit_id": "夜市", "minutes": 15, "at_least": True}
        ]


    def test_a_longer_stay_reaches_the_next_morning(self):
        meal = [{"name": "夜食", "minutes": 30}, {"name": "買い物", "minutes": 60}]
        before, after, _ = change(self.spots(30), {"type": "set_stay", "visit_id": "夜市", "activities": meal}, days=2)
        assert before[1]["continued_from"] is None
        assert after[1]["continued_from"] == {"visit_id": "夜市", "until": "01:00", "at_least": False}
        assert rows(after)["朝の受付"]["start"] == "00:45"
        assert rows(after)["朝の受付"]["issues"][0]["minutes"] == 15


class TestHotels:
    def spots(self):
        def hotel(vid, day, start, note):
            item = visit(vid, day, start, 0, 0, note=note)
            item["spot"]["category"] = "Hotel"
            return item
        return [visit("a", 1, "09:00", 60, 20), hotel("泊", 1, "10:20", "宿泊"),
                hotel("発", 2, "09:00", "出発"), visit("b", 2, "09:00", 60)]

    def order(self, *changes):
        _, after, _ = change(self.spots(), *changes, days=2, resolve=None)
        return [[r["visit_id"] for r in d["visits"]] for d in after]

    def test_last_means_before_the_hotel(self):
        assert self.order({"type": "move", "visit_id": "b", "day": 1}) == [["a", "b", "泊"], ["発"]]

    def test_first_means_after_leaving_the_hotel(self):
        assert self.order({"type": "move", "visit_id": "a", "day": 2, "position": "first"}) == [["泊"], ["発", "a", "b"]]

    def test_departure_stays_put(self):
        with pytest.raises(engine.ItineraryError):
            self.order({"type": "move", "visit_id": "発", "day": 1})


class TestOldData:
    def test_order_comes_from_the_time_for_old_plans(self):
        days = engine.load_days([visit("b", 1, "10:20", 60), visit("a", 1, "09:00", 60, 20)], sort_by_time=True)
        assert [v["id"] for v in days[1]] == ["a", "b"]

    def test_repeated_ids_stay_distinct(self):
        spots = [visit("a", 1, "09:00", 60, 20), visit("a", 1, "10:20", 60)]
        ids = [[v["id"] for v in engine.load_days(spots)[1]] for _ in range(2)]
        assert ids[0] == ids[1] == ["a", "a#2"]

    @pytest.mark.parametrize("spots", [None, [], ["x"], [{}], [{"id": "a", "startTime": "朝", "day": None, "spot": None}]])
    def test_broken_data_does_not_raise(self, spots):
        engine.dump_days(engine.load_days(spots, sort_by_time=True))
