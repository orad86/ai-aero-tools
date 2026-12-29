"""Call the keyless E6B calculator through the ai-aero-tools MCP server."""

from __future__ import annotations

import asyncio
import json
import sys
from typing import Any

from mcp import Client, StdioServerParameters

SERVER = StdioServerParameters(
    command="npx",
    args=["-y", "ai-aero-tools"],
)
CALCULATION = {
    "calculation": "wind_correction",
    "trueCourseDeg": 90,
    "tasKt": 120,
    "windDirectionDeg": 360,
    "windSpeedKt": 20,
}


def _text_content(result: Any) -> list[str]:
    """Return text blocks without assuming the result contains only text."""
    return [
        block.text for block in result.content if getattr(block, "type", None) == "text"
    ]


def _decode_payload(result: Any) -> Any:
    """Decode structured content, falling back to the server's JSON text block."""
    payload = result.structured_content
    if payload is not None:
        return payload

    for text in _text_content(result):
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            continue
    return None


async def run() -> int:
    try:
        async with Client(SERVER, read_timeout_seconds=30) as client:
            listing = await client.list_tools()
            print(f"Connected to ai-aero-tools: {len(listing.tools)} tools available.")

            if not any(tool.name == "calculate_e6b" for tool in listing.tools):
                print(
                    "The server did not advertise the calculate_e6b tool.",
                    file=sys.stderr,
                )
                return 1

            result = await client.call_tool("calculate_e6b", CALCULATION)
            if result.is_error:
                print("calculate_e6b returned an error:", file=sys.stderr)
                for message in _text_content(result):
                    print(message, file=sys.stderr)
                return 1

            payload = _decode_payload(result)
            if isinstance(payload, dict):
                explanation = payload.get("explanation")
                if isinstance(explanation, str) and explanation:
                    print(f"Explanation: {explanation}")
                print("Calculation result:")
                print(json.dumps(payload, indent=2, ensure_ascii=False))
            elif payload is not None:
                print(json.dumps(payload, indent=2, ensure_ascii=False))
            else:
                messages = _text_content(result)
                if not messages:
                    print("The tool returned no printable content.", file=sys.stderr)
                    return 1
                print("\n".join(messages))
            return 0
    except Exception as error:  # noqa: BLE001 - CLI boundary: keep startup/protocol errors readable.
        print(
            f"Could not run the ai-aero-tools MCP example: {type(error).__name__}: {error}",
            file=sys.stderr,
        )
        print(
            "Check that Node.js and npx are installed and that the package can be reached.",
            file=sys.stderr,
        )
        return 1


def main() -> None:
    raise SystemExit(asyncio.run(run()))


if __name__ == "__main__":
    main()
