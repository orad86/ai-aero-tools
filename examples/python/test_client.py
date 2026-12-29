"""Offline tests for the Python MCP example's output and error handling."""

import asyncio
import contextlib
import io
import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import client
from mcp.types import CallToolResult, TextContent


class FakeClient:
    def __init__(self, result=None, error=None):
        self.result = result
        self.error = error

    async def __aenter__(self):
        if self.error is not None:
            raise self.error
        return self

    async def __aexit__(self, *_args):
        return None

    async def list_tools(self):
        return SimpleNamespace(tools=[SimpleNamespace(name="calculate_e6b")])

    async def call_tool(self, _name, _arguments):
        return self.result


class PythonMcpExampleTests(unittest.TestCase):
    def test_success_prints_tool_count_and_explanation(self):
        payload = {
            "calculation": "wind_correction",
            "explanation": "Wind correction is 10 degrees.",
        }
        response = CallToolResult(content=[TextContent(text=json.dumps(payload))])
        stdout = io.StringIO()
        with (
            patch.object(client, "Client", return_value=FakeClient(result=response)),
            contextlib.redirect_stdout(stdout),
        ):
            status = asyncio.run(client.run())

        self.assertEqual(status, 0)
        self.assertIn("1 tools available", stdout.getvalue())
        self.assertIn("Explanation: Wind correction is 10 degrees.", stdout.getvalue())

    def test_tool_error_is_readable_and_has_no_traceback(self):
        response = CallToolResult(
            content=[TextContent(text="The requested calculation is unavailable.")],
            is_error=True,
        )
        stdout = io.StringIO()
        stderr = io.StringIO()
        with (
            patch.object(client, "Client", return_value=FakeClient(result=response)),
            contextlib.redirect_stdout(stdout),
            contextlib.redirect_stderr(stderr),
        ):
            status = asyncio.run(client.run())

        self.assertEqual(status, 1)
        self.assertIn("calculate_e6b returned an error", stderr.getvalue())
        self.assertIn("The requested calculation is unavailable.", stderr.getvalue())
        self.assertNotIn("Traceback", stderr.getvalue())

    def test_connection_error_is_readable_and_has_no_traceback(self):
        stdout = io.StringIO()
        stderr = io.StringIO()
        with (
            patch.object(
                client,
                "Client",
                return_value=FakeClient(error=RuntimeError("npx not found")),
            ),
            contextlib.redirect_stdout(stdout),
            contextlib.redirect_stderr(stderr),
        ):
            status = asyncio.run(client.run())

        self.assertEqual(status, 1)
        self.assertIn("RuntimeError: npx not found", stderr.getvalue())
        self.assertIn("Node.js and npx are installed", stderr.getvalue())
        self.assertNotIn("Traceback", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
