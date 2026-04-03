#!/usr/bin/env python3
"""Simple interactive chatbot powered by the Claude API."""

import os
import sys
import anthropic

# TODO: Add argument parsing to allow --system and --model flags from the CLI

SYSTEM_PROMPT = "You are a helpful assistant."
MODEL = "claude-opus-4-6"


def chat(client: anthropic.Anthropic) -> None:
    """Run an interactive chat session with Claude."""
    messages: list[anthropic.types.MessageParam] = []
    total_input_tokens = 0
    total_output_tokens = 0

    print(f"Claude Chat ({MODEL}). Type 'quit' or press Ctrl-C to exit.\n")

    while True:
        try:
            user_input = input("You: ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nGoodbye!")
            break

        if not user_input:
            continue
        if user_input.lower() in ("quit", "exit"):
            print("Goodbye!")
            break

        messages.append({"role": "user", "content": user_input})

        response = client.messages.create(
            model=MODEL,
            max_tokens=16000,
            system=SYSTEM_PROMPT,
            messages=messages,
        )

        assistant_text = next(
            (block.text for block in response.content if block.type == "text"), ""
        )

        messages.append({"role": "assistant", "content": assistant_text})

        total_input_tokens += response.usage.input_tokens
        total_output_tokens += response.usage.output_tokens
        print(
            f"\nClaude: {assistant_text}\n"
            f"[tokens — this turn: {response.usage.input_tokens} in / "
            f"{response.usage.output_tokens} out | "
            f"session total: {total_input_tokens} in / {total_output_tokens} out]\n"
        )


def main() -> None:
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        print("Error: ANTHROPIC_API_KEY environment variable is not set.", file=sys.stderr)
        sys.exit(1)

    client = anthropic.Anthropic(api_key=api_key)
    chat(client)


if __name__ == "__main__":
    main()
