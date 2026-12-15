# Evidence

What was seen and measured, kept so that decisions, pull requests and the case study can point at it.

- `proof/<label>/`: output of `npm run proof` for one slice or decision: screenshots, the accessibility scan and `report.md`.
- `options/<decision>/`: screenshots of options that were compared, including the ones that lost.
- `measurements/`: spikes, audits and results, each with the date and how it was produced.

Keep what a decision or a claim points at. Delete the rest before merging: a run of proof for a slice that was later rebuilt is noise.

Screens that show real people's data never go in here. Use sample data and say so in the caption.
