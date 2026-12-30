"""新しく隣り合った区間の移動時間"""
import pytest

from app.services import itinerary_service
from conftest import visit


def route(minutes, meters, source="osrm"):
    return {"duration_minutes": minutes, "distance_meters": meters, "source": source}


@pytest.fixture()
def asked(monkeypatch):
    calls = []

    def answer(requests):
        calls.extend(requests)
        return [answer.route] * len(requests)
    answer.route = route(12.4, 1600)
    answer.calls = calls
    monkeypatch.setattr(itinerary_service, "get_route_info_batch", answer)
    return answer


def leg(mode, **place):
    origin, destination = visit("a", 1, "09:00", 60, mode=mode), visit("b", 1, "10:20", 60)
    origin["spot"].update(place)
    return itinerary_service.resolve_legs([(origin, destination)])


def test_car_uses_the_road_time(asked):
    assert leg("car") == [(12, "estimated")]


def test_walk_uses_the_distance_not_the_driving_time(asked):
    assert leg("walk") == [(20, "estimated")]


def test_long_walk_is_left_unconfirmed(asked):
    asked.route = route(20, 15000)
    assert leg("walk") == [(None, "unknown")]


@pytest.mark.parametrize("mode", ["train", "bus", None])
def test_public_transport_is_unconfirmed_without_a_timetable(asked, mode):
    assert leg(mode) == [(None, "unknown")] and asked.calls == []


def test_place_without_a_location(asked):
    assert leg("car", location={"lat": 0.0, "lng": 0.0}) == [(None, "unknown")] and asked.calls == []


def test_route_service_down(no_network):
    assert leg("car") == [(None, "unknown")]
