---
name: research
description: Runs isolated, sourced research on one question (Calagopus behaviour, endpoints, libraries, the web) in the researcher sub-agent and returns a short tagged summary. Use when a fact is needed that has not been read in this session.
context: fork
agent: researcher
argument-hint: [question]
---
Research this question: $ARGUMENTS

Return only the Answer, tagged Evidence and Open questions, in under 300 words.
