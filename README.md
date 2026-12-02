# Handoff Proof

**Evidence before sign-off.** A browser-based workbench for shift leads and release reviewers. Paste fictional English passdown notes, find the relevant checks even when phrasing differs, and export a handoff which links every finding back to an original note.

## Try it

1. Open the [hosted demo on Netlify](https://handoff-proof.netlify.app/) or run `python3 -m http.server 8791 --directory public`.
2. Leave the fictional sample in place and click **Run semantic review**.
3. Review the four dated notes. Confirm their check assignments individually with **Use as evidence**. The first is a verified recovery test, the next two disagree on service health, and the final one is an expired readiness report. The fifth note is context, not evidence.
4. See the **NO-GO** decision and follow the note-ID links. Tick the human review statement to export the cited Markdown report. Exporting is separate from releasing a system.

## Implementation and evidence boundaries

- **Model:** the open [Xenova/all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2) ONNX port of [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), both Apache-2.0. Inference uses the q8 graph pinned to [revision 751bff3](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9), with [Transformers.js](https://github.com/huggingface/transformers.js) pinned to 3.8.1 and ONNX Runtime Web. The first run downloads roughly 23 MB of model weights plus runtime assets, with no paid API or token. Inference is done in a Web Worker on the device.
- **Semantics:** the model embeds notes and prerequisite examples, then cosine similarity offers a check assignment or abstains. Similarity scores are not calibrated probabilities. The model never reads hidden systems, invents text, or verifies a note's author. Its suggestion does not select “Use as evidence.”
- **Decision:** deterministic rules check named source, named owner, UTC observation time, freshness, explicit PASS/FAIL, and confirmed blockers. Contradictions and blockers are cited. Missing evidence stays PENDING, not GO. Plain notes are retained as unverified context. The app does not authorize or perform changes.
- **Privacy:** pasted notes and generated reports stay in the tab until the user explicitly downloads a Markdown file. The browser requests model/runtime assets from Hugging Face and jsDelivr; their servers can see normal request metadata but do not receive note text. No login, analytics, wallet, backend, source-system credentials, or persistent note storage. Use fictional notes only.
- **Fallback:** an explicitly labeled keyword mode remains usable if the model download or WASM inference fails, and it can be selected deliberately. It is not described as AI.
- **Limits:** three demo policies, English text and explicit source metadata. Does not understand every phrase or detect implied statuses. “Use as evidence” is a human assertion, not an authenticated control. It does not book, deploy, roll back, or email anything.

## Run tests and deploy

`npm test` runs offline logic tests. With Python Playwright and Chromium, `python test/browser-smoke.py` exercises the interaction from text to evidence and human-approved export on an HTTP server. `MODE=semantic` is the default; `MODE=rules` or `MODE=fallback` can verify the alternative paths.

The Netlify publish directory is `public`. No server-side runtime, build command or environment variable is required. Screenshots are included in the archive attached to the Devpost entry. See the [Devpost project](https://devpost.com/software/handoff-proof) for the video and demo.

The application and fictional sample were assembled on December 2, 2026 with Astra assistance. Open-source dependencies and model authors retain credit under their respective licenses. The fictional notes do not come from an employer or a real environment.
