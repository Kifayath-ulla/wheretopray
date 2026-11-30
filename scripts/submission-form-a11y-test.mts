import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SubmissionFormMod from "../src/components/SubmissionForm.tsx";

Object.assign(globalThis, { React });

const SubmissionForm =
  (SubmissionFormMod as unknown as { default?: typeof SubmissionFormMod }).default ??
  SubmissionFormMod;

const html = renderToStaticMarkup(
  React.createElement(SubmissionForm, {
    kind: "fix",
    placeId: "place-1",
    placeName: "Abdul Gafoor Masjid",
  }),
);

const labelMatch = html.match(/<label[^>]*\bfor="([^"]+)"[^>]*>What needs correcting\?<\/label>/);
assert.ok(labelMatch, `Expected visible label for issue select in:\n${html}`);

const selectMatch = html.match(/<select[^>]*\bid="([^"]+)"[^>]*\bname="issue"[^>]*>/);
assert.ok(selectMatch, `Expected select[name="issue"] with id in:\n${html}`);
assert.equal(labelMatch[1], selectMatch[1], "Label htmlFor must match select id");

const pairHtml = renderToStaticMarkup(
  React.createElement(
    React.Fragment,
    null,
    React.createElement(SubmissionForm, { kind: "fix", placeId: "place-1", placeName: "Place A" }),
    React.createElement(SubmissionForm, { kind: "fix", placeId: "place-1", placeName: "Place A", prefill: { fajr: "05:30" } }),
  ),
);
const ids = [...pairHtml.matchAll(/<select[^>]*\bid="([^"]+)"[^>]*\bname="issue"/g)].map((m) => m[1]);
assert.equal(ids.length, 2, "Expected two issue selects");
assert.notEqual(ids[0], ids[1], "Multiple fix forms on the same page must have distinct select ids");

console.log("submission-form-a11y: ok");
