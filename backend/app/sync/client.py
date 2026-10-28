"""HTTP-клієнт до Prozorro API: ретраї, пауза при 429/5xx, стрічки з next_page."""
from __future__ import annotations

import json
import logging
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Iterator

log = logging.getLogger("sync")

USER_AGENT = "prozorro-risk-indicators (coursework; github.com/Sheremetka/prozorro-risk-indicators)"


class NotFound(Exception):
    pass


def get_json(url: str, tries: int = 6, timeout: int = 60) -> dict[str, Any]:
    """GET з експоненційною паузою на мережевих помилках, 429 і 5xx."""
    delay = 2.0
    for attempt in range(1, tries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.load(resp)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise NotFound(url) from exc
            if exc.code == 429 or exc.code >= 500:
                retry_after = exc.headers.get("Retry-After")
                wait = float(retry_after) if retry_after and retry_after.isdigit() else delay
                log.warning("HTTP %s, повтор %d/%d через %.0fs: %s", exc.code, attempt, tries, wait, url)
            else:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
            wait = delay
            log.warning("мережева помилка (%s), повтор %d/%d через %.0fs", exc, attempt, tries, wait)
        if attempt == tries:
            break
        time.sleep(wait)
        delay = min(delay * 2, 120)
    raise RuntimeError(f"не вдалося отримати {url} після {tries} спроб")


def feed_url(base: str, offset: str | None, limit: int, opt_fields: str | None) -> str:
    params: dict[str, Any] = {"limit": limit}
    if offset:
        params["offset"] = offset
    if opt_fields:
        params["opt_fields"] = opt_fields
    return f"{base}?{urllib.parse.urlencode(params)}"


def iter_feed(base: str, offset: str | None, limit: int, opt_fields: str | None) -> Iterator[tuple[list[dict], str | None]]:
    """Сторінки стрічки змін (за dateModified). Повертає (записи, offset наступної сторінки).

    Порожня сторінка = дійшли до кінця; offset лишається тим самим, щоб наступний запуск
    продовжив звідти ж (інкрементальність).
    """
    while True:
        data = get_json(feed_url(base, offset, limit, opt_fields))
        items = data.get("data") or []
        next_offset = (data.get("next_page") or {}).get("offset")
        if not items:
            return
        yield items, next_offset
        if not next_offset or next_offset == offset:
            return
        offset = next_offset


def get_object(base: str, obj_id: str) -> dict[str, Any] | None:
    """Повна картка об'єкта; None, якщо об'єкт видалено або приховано."""
    try:
        return get_json(f"{base}/{obj_id}").get("data")
    except NotFound:
        return None
