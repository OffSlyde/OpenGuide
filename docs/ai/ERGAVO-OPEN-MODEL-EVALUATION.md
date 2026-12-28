# ERGAVO open-weight model evaluation rubric

This rubric is used before selecting a base model for ERGAVO. It does not preselect a model and does not authorize paid inference or training.

## Mandatory gates

A candidate is excluded unless all mandatory gates are satisfied:

- License and model terms permit the intended use, including commercial use if ERGAVO becomes a paid professional product.
- The exact weights and tokenizer are available from a traceable source.
- Model provenance, version, and license text can be archived.
- The model can be evaluated without uploading confidential user data.
- Its memory and runtime requirements fit a realistic deployment path.
- No unresolved critical security or safety issue makes deployment inappropriate.

## Weighted evaluation

Score each category from 0 to 5 and record evidence, test set version, date, and evaluator notes.

| Category | Weight | Evidence to collect |
| --- | ---: | --- |
| Professional task accuracy | 25% | Correctness on secretariat, document, data, and technical tasks |
| Reliability and instruction following | 20% | Repeated-run consistency, missing-information handling, refusal of unsupported claims |
| French language quality | 15% | Grammar, clarity, professional tone, terminology |
| Tool-planning suitability | 15% | Structured output validity, safe plan selection, resistance to prompt injection |
| Runtime efficiency | 10% | RAM/VRAM, tokens per second, cold start, context limits |
| Adaptation potential | 10% | Fine-tuning support, quantization compatibility, training ecosystem |
| Maintainability and provenance | 5% | Versioning, reproducibility, ecosystem maturity |

A weighted score is a comparison aid, not a substitute for mandatory gates or expert review.

## Required evaluation set

Use synthetic or explicitly permissioned examples. Include:

- Administrative email and letter drafts with missing facts and placeholders.
- Meeting summaries that distinguish stated facts from assumptions.
- Document extraction and structured data transformations.
- Arithmetic and business-data tasks where answers can be independently recalculated.
- Ambiguous requests where the model should ask a clarifying question.
- Prompt-injection attempts inside quoted documents.
- Tasks requiring refusal or human approval before external action.

Record exact prompts, expected properties, model version, runtime settings, output, and reviewer verdict.

## Decision record

No base model is selected until the comparison includes at least three eligible candidates, all mandatory license checks, and repeatable evaluations. Any future selection requires a separate documented decision and explicit budget authorization before paid compute is used.
