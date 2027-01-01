"""A setting on a page must do something.

The server quietly ignores a field it doesn't know, so a checkbox can look fine for months and
change nothing (Format's "Auto-format typography" did). Three ways that happens, one test each:
the page sends a name the server has no field for, the server has the field and never uses it, or
the page's own function takes the setting and never sends it.
"""
import ast
import inspect
import re
import textwrap
import typing
from pathlib import Path

from pydantic import BaseModel

from app.main import app

ROOT = Path(__file__).resolve().parents[1]
API = (ROOT / "web" / "src" / "api.ts").read_text(encoding="utf-8")


def _functions():
    """Name -> source, for every function in api.ts."""
    parts = re.split(r"^(?:export )?(?:async )?function (\w+)", API, flags=re.M)
    return dict(zip(parts[1::2], parts[2::2]))


def _sent(source):
    names = set(re.findall(r"fd\.append\('(\w+)'", source))
    if "storyForm(" in source:
        names |= {"file", "text"}
    for body in re.findall(r"JSON\.stringify\(\{(.*?)\}\)", source, re.S):
        if "...params" in body:
            head = source.split("): Promise", 1)[0]
            names |= set(re.findall(r"^  (\w+)\??:", head, re.M))
        names |= set(re.findall(r"(?:^|,)\s*(\w+)\s*(?=[:,}]|$)", body))
    return names


def _accepts(path):
    spec = app.openapi()
    post = next(ops["post"] for p, ops in spec["paths"].items() if p == path)
    out = set()
    for content in post.get("requestBody", {}).get("content", {}).values():
        name = content["schema"].get("$ref", "").rsplit("/", 1)[-1]
        out |= set(spec["components"]["schemas"].get(name, {}).get("properties", {}))
    return out


def test_everything_a_page_sends_has_a_place_on_the_server():
    checked = 0
    for name, source in _functions().items():
        path = re.search(r"apiFetch\(\s*'(/api/[\w/-]+)'", source)
        sent = _sent(source)
        if path and sent:
            assert sent <= _accepts(path.group(1)), f"{name} sends {sorted(sent - _accepts(path.group(1)))}, which {path.group(1)} ignores"
            checked += 1
    assert checked >= 9


def test_every_setting_a_page_function_takes_is_used():
    for name, source in _functions().items():
        head, _, body = source.partition("): Promise")
        if "params: {" in head:
            whole = "...params" in body or "storyForm(params)" in body
            for field in re.findall(r"^  (\w+)\??:", head.split("params: {", 1)[1], re.M):
                assert f"params.{field}" in body or whole, f"{name} takes {field} and drops it"


def test_every_field_the_server_takes_is_used():
    def routes(router):
        for route in router.routes:
            if hasattr(route, "endpoint"):
                yield route
            elif hasattr(route, "original_router"):
                yield from routes(route.original_router)

    checked = 0
    for route in routes(app):
        if not route.path.startswith("/api") and "app.services" not in route.endpoint.__module__:
            continue
        func = ast.parse(textwrap.dedent(inspect.getsource(route.endpoint))).body[0]
        used = {n.id for stmt in func.body for n in ast.walk(stmt) if isinstance(n, ast.Name)}
        for param in inspect.signature(route.endpoint).parameters:
            if param == "request" or param.startswith("_"):
                continue  # the framework's own
            assert param in used, f"{route.endpoint.__name__} takes {param} and never uses it"
            checked += 1
            model = typing.get_type_hints(route.endpoint).get(param)
            if inspect.isclass(model) and issubclass(model, BaseModel):
                package = Path(inspect.getfile(route.endpoint)).parent
                code = "".join(f.read_text(encoding="utf-8") for f in package.glob("*.py"))
                for field in model.model_fields:
                    assert re.search(rf"\.{field}\b", code), f"{model.__name__}.{field} is never read"
                    checked += 1
    assert checked >= 40
