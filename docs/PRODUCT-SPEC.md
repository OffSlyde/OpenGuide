[PRODUCT-SPEC.md](https://github.com/user-attachments/files/36650158/PRODUCT-SPEC.md)
# OpenGuide — Product Specification

**Version:** 1.0  
**Status:** MVP scope

## 1. Product summary

OpenGuide is an accessible, open digital ecosystem. The first release must prove one simple promise: a person can arrive with a practical need and leave with a useful result, without needing technical expertise.

## 2. Target users and needs

| User group | Need |
|---|---|
| Digital beginners | Clear guidance without jargon |
| Students and learners | Explanations, study support, and practice |
| Job seekers | CVs, cover letters, interview preparation |
| Employees and freelancers | Writing, analysis, and organization |
| Associations and small organizations | Practical documents and simple workflows |
| Developers and contributors | Open code, clear documentation, and extension points |

## 3. MVP scope

### Must have

- Responsive interface designed for mobile first.
- Guest access with no mandatory registration.
- French and English interface.
- AI conversation through a server-side API.
- Clear loading, error, and quota states.
- Conversation context during an active session.
- Basic text generation: letters, emails, summaries, and reformulations.
- Safe handling of user input and uploaded content, if uploads are enabled.
- No API secrets in browser code.
- Clear notice when content is AI-generated or not independently verified.

### Should have

- Local conversation history with a clear explanation that it may be lost when browser data is cleared.
- Copy and export of generated content.
- Simple guided task templates, starting with writing and understanding documents.
- Accessible keyboard navigation and readable contrast.
- Basic feedback mechanism.

### Later releases

- Optional accounts and cross-device synchronization.
- Workspace projects and task tracking.
- Document upload and extraction beyond the first supported formats.
- Learn journeys and quizzes.
- External integrations and authorized actions.
- Multi-model routing.
- Public extension directory and developer API.

## 4. Core user journeys

### Journey A — Ask for help

1. User opens the site.
2. User enters a request in natural language.
3. OpenGuide identifies the task and responds.
4. User can refine the result.
5. User can copy or export the result.

### Journey B — Create a document

1. User chooses a creation prompt or describes the desired document.
2. OpenGuide asks only for essential missing information.
3. OpenGuide drafts the content.
4. User reviews and edits it.
5. User copies or exports it.

### Journey C — Understand a document

1. User provides text or a supported document.
2. OpenGuide summarizes it in plain language.
3. OpenGuide distinguishes what the document says from its interpretation.
4. OpenGuide identifies uncertainties and suggests next steps.
5. User remains responsible for decisions and external submissions.

## 5. UX requirements

- The main action is immediately obvious.
- Avoid technical jargon in user-facing screens.
- Support small screens and touch interactions.
- Provide visible feedback during long-running operations.
- Never imply an action succeeded unless the service confirms success.
- Keep essential functionality usable without an account.
- Explain guest-mode data limitations before users rely on persistence.

## 6. Accessibility requirements

Target WCAG 2.2 AA as the design goal, subject to testing:
- Semantic structure and accessible labels.
- Keyboard operability.
- Visible focus states.
- Sufficient contrast.
- Text resizing and responsive layouts.
- Clear error messages.
- Avoid color as the only way to communicate status.
- Plain-language interface copy.

## 7. Privacy and trust requirements

- Collect only data necessary for the requested function.
- Explain third-party model processing before sensitive uploads where appropriate.
- Do not use private user content for model training without explicit informed consent.
- Define retention and deletion behavior before introducing accounts.
- Provide a way to export user-created content.
- Require confirmation for consequential external actions.
- Treat uploaded documents and retrieved content as untrusted input.

## 8. MVP acceptance criteria

The MVP is not complete until:
- The site loads and is usable in current iPhone Safari.
- Guest users can start a conversation without registration.
- The AI endpoint returns a real response.
- French and English UI strings work.
- Errors and quota exhaustion are presented clearly.
- At least one useful output can be copied or exported.
- No provider secret is exposed in frontend assets or network responses.
- Requests are protected by input validation and basic abuse controls.
- No paid fallback or automatic billing is enabled.
- The deployment can be reproduced from documented steps.

## 9. Product metrics

Primary:
- Percentage of sessions where users report completing a useful task.

Secondary:
- Successful task completion.
- Repeat use.
- Time-to-first-useful-result.
- Beginner task success.
- Error rate and availability.
- Cost and quota consumption per useful task.
- User feedback and accessibility issues.

Do not publish user counts, usage metrics, or impact claims unless measured and verifiable.
