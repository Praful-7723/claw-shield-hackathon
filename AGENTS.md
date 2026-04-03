# Agent Memory Protocol

## Core Rule
A file called MEMORY.md exists in this project root.
It is the single source of truth for all AI agents working on this project.

## On Every Session Start
1. Check if MEMORY.md exists in the project root
2. If it exists → read it fully before touching any code
3. If it does NOT exist → scan the entire project and create it now
4. Confirm understanding by summarizing: what the app does, 
   what was last worked on, and what comes next

## On Every Confirmed Change
After the user approves any change, immediately update MEMORY.md to reflect:
- What was just implemented
- Current state of the app
- Any new files, libraries, or decisions made
- What is next

## Trigger Words
- "check memory" → re-read MEMORY.md and summarize current state
- "update memory" → rewrite MEMORY.md based on everything done this session
- "where did we stop" → read MEMORY.md and report last known state

## What MEMORY.md Is Not
- It is NOT a README
- It is NOT for end users
- It is an internal state file for AI agents ONLY
