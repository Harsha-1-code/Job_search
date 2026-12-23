"""Standalone Vercel Python serverless entrypoint for the Teak AI backend."""

import os
import sys

SERVER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if SERVER_DIR not in sys.path:
    sys.path.insert(0, SERVER_DIR)

from ai_server import app  # noqa: E402, F401
