"""Small, deterministic study aids made from a learner's own text.

No provider, database queries or application state here. Quotes stay verbatim.
An ambiguous formula becomes a reading diagram rather than a guessed graph.
"""

from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass

from sympy import Float, Rational

from ..adapters.math import MathError, compile_expression
from ..errors import ApiError
from .card_visuals import parse_visual

# Only complete, explicit assignments are eligible for plotting. In particular,
# never accept the prefix of a longer equation or evaluate arbitrary PDF text.
_ASSIGNMENT = re.compile(r"(?<![a-zA-Z0-9_])(?:[fgh]\s*\(\s*x\s*\)|y)\s*=\s*")
_END_OF_EXPRESSION = re.compile(r"[\n，,;；。$！？!?]|\.(?=\s|$)")
_DOMAIN = re.compile(r"(?:[<>≤≥≠]\s*x\b|x\s*(?:[<>≤≥≠∈]|\\(?:in|ge|le|ne)\b)|定义域|分段函数)")
_OPERAND = re.compile(r"(?:sin|cos|tan|exp|log|sqrt|abs|pi|[x0-9+*/^().-])+")
_SENTENCE = re.compile(r"(?<=[。！？!?])\s*|(?<=\.)\s+|\n+")
_HEADINGS = re.compile(r"^(?:定义|定理|性质|命题|推论|例题|引理|Definition|Theorem|Lemma)\b", re.IGNORECASE)
_TERM = re.compile(r"[a-zA-Z]{3,}|[\u3400-\u9fff]{2,}|\d+(?:\.\d+)?|[^\s，。,.、；;：:！？!?]+")
# Prefer a complete term over a fragment of a continuous Chinese sentence.
# Each match is still a literal part of the selected source.
_MATH_TERM = re.compile(
    r"一致连续|一致收敛|收敛半径|收敛区间|极限|收敛|发散|数列|级数|有界|无界|单调|连续|间断点|"
    r"可微|可导|偏导数|导数|微分|不定积分|定积分|积分|原函数|反函数|复合函数|函数|定义域|值域|"
    r"充分必要条件|充分条件|必要条件|充要条件|唯一性|开区间|闭区间|向量空间|线性无关|线性相关|"
    r"特征向量|特征值|向量|行列式|矩阵|方程|不等式|概率|期望|方差|平行|垂直|相似|全等"
)


@dataclass(frozen=True)
class Excerpt:
    title: str
    definition: str
    formula: str
    page: int


def compact(text: str, width: int) -> str:
    line = " ".join(text.split())
    return line if len(line) <= width else line[: width - 1].rstrip() + "…"


def statements(text: str) -> list[str]:
    return [part.strip() for part in _SENTENCE.split(text) if any(c.isalnum() for c in part)]


def _right_hand_side(text: str, assignment: re.Match[str]) -> str | None:
    """Exclude terms in a larger equation, line wraps, and restricted domains."""
    before = text[: assignment.start()].rstrip()
    if before.endswith(tuple("+-−×÷*/^=0123456789")):
        return None
    start = assignment.end()
    stop = _END_OF_EXPRESSION.search(text, start)
    if not stop and len(text) >= 3000:
        # The excerpt limit could have cut off a term at the end.
        return None
    end = stop.start() if stop else len(text)
    if not 0 < end - start <= 120:
        return None
    if stop and stop[0] == "\n" and text[stop.end() :].lstrip().startswith(tuple("+-−×÷*/^=")):
        return None
    if stop and stop[0] in "，,;；$\n":
        rest = _SENTENCE.split(text[stop.end() : stop.end() + 120], maxsplit=1)[0]
        if _DOMAIN.search(rest):
            return None
    if _DOMAIN.search(_SENTENCE.split(before)[-1]):
        return None
    return text[start:end].strip()


def curve_expression(text: str) -> str | None:
    for match in _ASSIGNMENT.finditer(text):
        expr = _right_hand_side(text, match)
        if not expr:
            continue
        expr = expr.replace("−", "-").replace("×", "*").replace("÷", "/").replace("**", "^")
        expr = expr.replace("²", "^2").replace("³", "^3")
        expr = re.sub(r"\^\{([0-9])\}", r"^\1", expr)
        expr = re.sub(r"\\(sin|cos|tan|exp|log)", r"\1", expr)
        if re.search(r"\d\s+\d", expr):
            continue
        expr = re.sub(r"\s+", "", expr)
        expr = re.sub(r"(?<=\d)(?=x|\()", "*", expr)
        if "x" not in expr or not _OPERAND.fullmatch(expr):
            continue
        # Keep hostile or excessively expensive expressions off the symbolic path.
        if re.search(r"\d{7,}|//|\*\*|\^(?![1-6](?![\d.^]))", expr) or expr.count("^") > 4:
            continue
        try:
            compiled = compile_expression(expr, for_domain_check=True)
            if compiled.free_symbols == ["x"]:
                return expr
        except (MathError, ValueError, ArithmeticError):
            continue
    return None


def excerpt(text: str, page: int) -> Excerpt:
    """Keep a complete short excerpt and use its heading as the card title."""
    quote = text.strip()[:3000]
    parts = statements(quote)
    if not parts:
        raise ApiError("unprocessable", "这段内容没有可用的文字或数字，请补录本页的一条定义或公式。")
    first = next((part for part in parts if _HEADINGS.match(part)), None)
    if first is None:
        first = next((part for part in parts if len(part) >= 4 and not part.isdigit()), parts[0])
    expression = curve_expression(quote)
    title = compact(first.rstrip("。.：:"), 46) or f"教材第 {page} 页"
    return Excerpt(title, quote, f"y={expression}" if expression else "", page)


def _concept_diagram(title: str, text: str, page: int) -> dict:
    fragments = statements(text)
    points = [part for part in fragments if part.rstrip("。.：:") != title]
    if len(points) < 2:
        points = [s.strip() for s in re.split(r"[，,；;：:。]|\.\s+", text) if s.strip()]
    points = [part for part in points if part != title] or fragments or [text]
    # A branching outline indicates source order, never a logical implication.
    nodes = [
        {"kind": "region", "id": "topic-box", "xMin": 0, "xMax": 40, "yMin": 37, "yMax": 63},
        {"kind": "label", "id": "topic", "x": 2, "y": 50, "text": compact(title, 14)},
    ]
    items = points[:3]
    for i, part in enumerate(items):
        y = 50 + (len(items) - 1 - i * 2) * 17
        nodes.extend(
            [
                {"kind": "segment", "id": f"line-{i}", "from": [40, 50], "to": [55, y], "tone": "muted"},
                {
                    "kind": "region",
                    "id": f"box-{i}",
                    "xMin": 55,
                    "xMax": 100,
                    "yMin": y - 12,
                    "yMax": y + 12,
                    "tone": "teal",
                },
                {
                    "kind": "label",
                    "id": f"excerpt-{i}",
                    "x": 57,
                    "y": y,
                    "tone": "teal",
                    "text": compact(part, 15),
                },
            ]
        )
    return {
        "board": "diagram",
        "summary": "本地要点图，按原文顺序整理。可切换到 2D 函数手动绘图。",
        "diagramScene": {
            "version": 1,
            "title": compact(title, 72),
            "viewBox": {"xMin": 0, "xMax": 100, "yMin": 0, "yMax": 100},
            "caption": f"第 {page} 页 · " + compact(text, 210),
            "nodes": nodes,
        },
    }


def reading_visual(card) -> dict:
    expr = curve_expression(f"{card.formula}\n{card.definition}")
    if expr:
        function = compile_expression(expr, for_domain_check=True)
        values = [
            value
            for x in range(-3, 4)
            if (value := function.evaluate(x)) is not None and abs(value) <= 9000
        ]
        if len(values) >= 2:
            scene = {
                "board": "explore",
                "summary": "本地识别的函数表达式，仅展示采样区间。请对照原文核实定义域。",
                "functionScene": {
                    "curves": [{"id": "f", "expression": expr, "label": "y", "visible": True}],
                    "activeId": "f",
                    "xMin": -3,
                    "xMax": 3,
                    "yMin": min(0, *values) - 1,
                    "yMax": max(0, *values) + 1,
                },
            }
            try:
                return parse_visual(json.dumps(scene))
            except (MathError, ValueError, ArithmeticError):
                pass
    return parse_visual(json.dumps(_concept_diagram(card.name, card.definition, card.page_start)))


def _cloze(text: str, index: int) -> tuple[str, str]:
    """Hide one exact source term, preserving enough context for recall."""
    known = list(_MATH_TERM.finditer(text))
    terms = known or [term for term in _TERM.finditer(text) if any(c.isalnum() for c in term[0])]
    if not terms:
        raise ApiError("unprocessable", "卡片没有可出题的正文，请补录后重试。")
    terms.sort(key=lambda term: (not any(c.isalpha() for c in term[0]), -len(term[0])))
    target = terms[index % len(terms)]
    word = target[0]
    length = min(len(word), 24)
    if not known and re.fullmatch(r"[\u3400-\u9fff]+", word):
        length = min(6, max(2, len(word) // 2))
    end = target.end()
    start = end - length
    if start == 0 and end == len(text):
        start = max(0, end // 2)
    left = text[max(0, start - 100) : start]
    right = text[end : end + 100]
    return f"{left}____{right}", text[start:end]


def reading_question(card, index: int) -> dict:
    expr = curve_expression(f"{card.formula}\n{card.definition}")
    if expr:
        compiled = compile_expression(expr, for_domain_check=True)
        # Domain checking deliberately retains unevaluated divisions. Evaluate
        # only after checking the original expression at the chosen point.
        exact = compiled.expression.xreplace(
            {v: Rational(str(v)) for v in compiled.expression.atoms(Float)}
        )
        values = (2, 1, -1, 3, -2, 0, -3, 4, -4, 5, -5)
        for offset in range(len(values)):
            x = values[(index + offset) % len(values)]
            if compiled.evaluate(x) is None:
                continue
            value = exact.subs(compiled.symbol, x).doit()
            if value.is_Rational and len(str(value)) <= 32:
                return {
                    "title": f"函数求值 · x={x}",
                    "exercise_type": "computation",
                    "statement": f"按本卡中的表达式 $y={expr}$，代入 $x={x}$，求 $y$ 的值。",
                    "hint": "把每个 x 都替换为题给的数值，先算乘方，再算乘除与加减。",
                    "solution_steps": [f"将 $x={x}$ 代入 $y={expr}$。", f"化简得到 $y={value}$。"],
                    "checks": ["是否代入了全部自变量？", "检查括号、指数和负号。"],
                    "answer_check": {"kind": "expression", "expected": str(value)},
                }
    statement, expected = _cloze(card.definition, index)
    return {
        "title": f"原文填空 · 第 {card.page_start} 页",
        "exercise_type": "recall",
        "statement": f"根据第 {card.page_start} 页的摘录，补全空缺处的文字。只填写缺失部分。\n\n{statement}",
        "hint": f"留意前后文。空缺部分共 {len(expected)} 个字符。",
        "solution_steps": [
            f"填入「{expected}」。",
            f"对照原文「{statement.replace('____', expected, 1)}」",
        ],
        "checks": ["只填写空缺部分。", "对照原文的用词和符号。"],
        "answer_check": {"kind": "source_text", "expected": expected},
    }


def grade_recall(answer: str, expected: str) -> dict:
    def normalize(value: str) -> str:
        return "".join(unicodedata.normalize("NFC", value).split())

    match = normalize(answer) == normalize(expected)
    return {
        "status": "auto_checked" if match else "needs_review",
        "grading_scope": "source_text",
        "checker": "source_text",
        "correct": match,
        "score": 100 if match else 0,
        "reference_answer": expected,
        "needs_review": not match,
        "summary": "填空与原文一致。"
        if match
        else "本次填空与原文不一致。若使用了等义表述，请对照教材自行核实。",
        "error_types": [] if match else ["source_text_mismatch"],
    }
