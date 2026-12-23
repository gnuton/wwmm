import assert from "node:assert/strict";
import {
  baseTitleOf,
  createThumbIndex,
  extractRegions,
  findBestMatch,
  formatThumbnailTsv,
  normalizeThumbKey,
  parseThumbnailTsv,
  prepareEntryMeta,
  scoreCandidate,
} from "./lib/thumbnails.mjs";

// Title/base normalization.
assert.equal(baseTitleOf("10-Yard Fight (Japan) (En).png"), "10-Yard Fight");
assert.equal(baseTitleOf("Bosszu (1988)(Selindek Software Studio)(hu)[cr Pingvin].png"), "Bosszu");
assert.equal(baseTitleOf("Plain Title"), "Plain Title");

assert.equal(normalizeThumbKey("The Legend of Zelda"), "legend of zelda");
assert.equal(normalizeThumbKey("Legend of Zelda, The"), "legend of zelda");
assert.equal(normalizeThumbKey("A Nightmare on Elm Street"), "nightmare on elm street");
assert.equal(normalizeThumbKey("Nightmare on Elm Street, A"), "nightmare on elm street");
assert.equal(normalizeThumbKey("Bill & Ted's Excellent Adventure"), normalizeThumbKey("Bill _ Teds Excellent Adventure"));
assert.equal(normalizeThumbKey("Advanced Dungeons & Dragons"), normalizeThumbKey("Advanced Dungeons and Dragons"));
assert.equal(normalizeThumbKey("Bard's Tale II"), normalizeThumbKey("Bards Tale 2"));
assert.equal(normalizeThumbKey("Aero the Acro-Bat II"), "aero the acro bat 2");
assert.equal(normalizeThumbKey("Café International"), "cafe international");
assert.equal(normalizeThumbKey("2-in-1: Foo + Bar"), "2 in 1 foo and bar");

assert.deepEqual([...extractRegions("10-Yard Fight (JP - US) (Rev-1)")].sort(), ["japan", "usa"]);
assert.deepEqual([...extractRegions("Foo (UE)")].sort(), ["europe", "usa"]);
assert.deepEqual([...extractRegions("Bar (USA, Europe) (En)")].sort(), ["europe", "usa"]);
assert.deepEqual([...extractRegions("World Game (World)")].sort(), ["world"]);
assert.deepEqual([...extractRegions("No Region Game")], []);

// Candidate scoring prefers region/clean variants over mismatched/Beta/bracket ones.
{
  const meta = prepareEntryMeta({ title: "10-Yard Fight (JP) (Rev-1)", romFileName: "10-Yard Fight (JP) (Rev-1).nes" });
  const jp = "10-Yard Fight (Japan) (En) (Rev 1)";
  const us = "10-Yard Fight (USA) (Retro-Bit Generations) (Aftermarket) (Unl)";
  const hack = "10-Yard Fight (Japan) (En)[h]";
  assert.ok(scoreCandidate(meta, jp) > scoreCandidate(meta, us), "region+rev should beat region mismatch/unl");
  assert.ok(scoreCandidate(meta, jp) > scoreCandidate(meta, hack), "clean candidate should beat hacked candidate");
  const unknown = "10-Yard Fight (Unknownland)";
  assert.ok(scoreCandidate(meta, jp) > scoreCandidate(meta, unknown), "known region should beat unknown region");
}

{
  const meta = prepareEntryMeta({
    title: "$100,000 Pyramid, The",
    romFileName: "$100,000 Pyramid, The (1988)(Box Office)[cr ATC].zip",
    year: "1988",
    publisher: "Box Office",
  });
  const exact = "$100,000 Pyramid, The (1988)(Box Office)[cr ATC]";
  const yearMismatch = "$100,000 Pyramid, The (1989)(Box Office)[cr ATC]";
  const pubMatch = "$100,000 Pyramid, The (1988)(Box Office)[cr Other]";
  assert.ok(scoreCandidate(meta, exact) > scoreCandidate(meta, yearMismatch), "year match should win");
  assert.ok(scoreCandidate(meta, exact) > scoreCandidate(meta, pubMatch), "exact filename should win");
  assert.ok(scoreCandidate(meta, exact) > scoreCandidate(meta, "$100,000 Pyramid, The (1988)(Other)[cr ATC]"), "publisher should help");
}

// findBestMatch: exact, trailing I, fuzzy, guards.
{
  const index = createThumbIndex([
    "10-Yard Fight (Japan).png",
    "10-Yard Fight (USA) (Rev 1).png",
    "ActRaiser (USA).png",
    "ActRaiser 2 (USA).png",
    "Art of Fighting (USA).png",
    "Battle Dodge Ball II (USA).png",
    "Dinosaur's Tale, A (USA).png",
    "Color of Magic, The (1988)(Publisher).png",
    "Game (1985)(Pub).png",
    "Game (1988)(Pub).png",
  ]);

  const m1 = findBestMatch(prepareEntryMeta({ title: "10-Yard Fight (JP)", romFileName: "10-Yard Fight (JP).nes" }), index);
  assert.equal(m1.name, "10-Yard Fight (Japan).png");
  assert.equal(m1.match, "exact");

  const m2 = findBestMatch(prepareEntryMeta({ title: "ActRaiser I", romFileName: "ActRaiser I.sfc" }), index);
  assert.equal(m2.name, "ActRaiser (USA).png");
  assert.equal(m2.match, "trailing-i");

  const m3 = findBestMatch(prepareEntryMeta({ title: "Battle Dodgeball II", romFileName: "Battle Dodgeball II.sfc" }), index);
  assert.equal(m3.name, "Battle Dodge Ball II (USA).png");
  assert.equal(m3.match, "fuzzy");

  // Numeric mismatch must not fuzzy-match the wrong sequel.
  const m4 = findBestMatch(prepareEntryMeta({ title: "Art of Fighting II", romFileName: "Art of Fighting II.sfc" }), index);
  assert.equal(m4, null);

  // Fuzzy C64 match must respect year.
  const m5 = findBestMatch(prepareEntryMeta({
    title: "Colour of Magic",
    romFileName: "Colour of Magic (1984)(Pub).zip",
    year: "1984",
    publisher: "Pub",
  }), index);
  assert.equal(m5, null, "year guard should reject 1988 candidate for 1984 entry");

  // Spaces/apostrophes/article differences in fuzzy: Dinosaur's Tale, A -> A Dinosaur Tale
  const m6 = findBestMatch(prepareEntryMeta({ title: "A Dinosaur Tale (U)", romFileName: "A Dinosaur Tale (U).md" }), index);
  assert.equal(m6.name, "Dinosaur's Tale, A (USA).png");

  // Too-distant titles should not match.
  const m7 = findBestMatch(prepareEntryMeta({ title: "Completely Different Game", romFileName: "x.nes" }), index);
  assert.equal(m7, null);
}

// TSV round-trip: sorting, empty columns, CRLF/BOM tolerance.
{
  const tsv = formatThumbnailTsv([
    { romFileName: "b.nes", snap: "B (USA)", title: "", boxart: "B Box" },
    { romFileName: "a.nes", snap: "", title: "A (Japan)", boxart: "" },
  ]);
  const lines = tsv.trimEnd().split("\n");
  assert.equal(lines[0], "romFileName\tsnap\ttitle\tboxart");
  assert.equal(lines[1], "a.nes\t\tA (Japan)\t");
  assert.equal(lines[2], "b.nes\tB (USA)\t\tB Box");
  const parsed = parseThumbnailTsv("\uFEFF" + tsv.replace(/\n/g, "\r\n"));
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.map.get("a.nes").title, "A (Japan)");
  assert.equal(parsed.map.get("b.nes").boxart, "B Box");
}

console.log("thumbnail tests passed");
