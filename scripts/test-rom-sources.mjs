#!/usr/bin/env node
import assert from "node:assert/strict";
import {
  LETTER_BUCKETS,
  foldInitial,
  slugify,
  parseTosecFilename,
  pickTosecGames,
  formatTosecTsv,
  parseTosecTsv,
  parseHfTreeFiles,
  extractArchiveZipViewRows,
  pickArchiveZipGames,
  formatArchiveZipTsv,
  parseArchiveZipTsv,
  archivePathMatchesFolder,
  MAX_ARCHIVE_ZIP_BYTES,
} from "./lib/rom-sources.mjs";

// LETTER_BUCKETS
assert.equal(LETTER_BUCKETS.length, 26);
assert.equal(LETTER_BUCKETS[0], "A");
assert.equal(LETTER_BUCKETS[25], "Z");

// foldInitial: matches menu-model bucket logic (NFKD, marks, latin fold, first A-Z else #)
assert.equal(foldInitial("Super Mario Bros."), "S");
assert.equal(foldInitial("Éclair"), "E");
assert.equal(foldInitial("  España"), "E");
assert.equal(foldInitial("ßeta"), "S");
assert.equal(foldInitial("Æon"), "A");
assert.equal(foldInitial("Œuvre"), "O");
assert.equal(foldInitial("Øresund"), "O");
assert.equal(foldInitial("Łódź"), "L");
assert.equal(foldInitial("Þór"), "T");
assert.equal(foldInitial("Ŋ"), "N");
assert.equal(foldInitial("123 to Life"), "#");
assert.equal(foldInitial("..."), "#");
assert.equal(foldInitial(""), "#");
assert.equal(foldInitial("   "), "#");
assert.equal(foldInitial(null), "#");
assert.equal(foldInitial(undefined), "#");

// slugify
assert.equal(slugify("Super Mario Bros. (USA)"), "super-mario-bros-usa");
assert.equal(slugify("  Crème Brûlée  "), "creme-brulee");
assert.equal(slugify("--Hello__World--"), "hello-world");
assert.equal(slugify("___"), "item");
assert.equal(slugify("", "fallback"), "fallback");
assert.equal(slugify(null, "x"), "x");

// parseTosecFilename
assert.deepEqual(parseTosecFilename("Bubble Bobble (1987)(Firebird).zip"), {
  title: "Bubble Bobble",
  year: "1987",
  publisher: "Firebird",
});
assert.deepEqual(parseTosecFilename("Foo (19xx)(-)(de)[cr X].zip"), {
  title: "Foo",
  year: "",
  publisher: "-",
});
assert.deepEqual(parseTosecFilename("Bar (1990)(Pub)(Side A)[a].zip"), {
  title: "Bar",
  year: "1990",
  publisher: "Pub",
});
assert.deepEqual(parseTosecFilename("No Year Game (Pub).zip"), {
  title: "No Year Game",
  year: "",
  publisher: "",
});
assert.deepEqual(parseTosecFilename("Solo Title.zip"), {
  title: "Solo Title",
  year: "",
  publisher: "",
});
assert.deepEqual(parseTosecFilename("Lang Only (1990)(de).zip"), {
  title: "Lang Only",
  year: "1990",
  publisher: "",
});
assert.deepEqual(parseTosecFilename("Side Only (1990)(Side A).zip"), {
  title: "Side Only",
  year: "1990",
  publisher: "",
});
assert.deepEqual(parseTosecFilename("Versioned (1990)(v1.2).zip"), {
  title: "Versioned",
  year: "1990",
  publisher: "",
});
assert.deepEqual(parseTosecFilename("Disk One (1990)(Disk 1).zip"), {
  title: "Disk One",
  year: "1990",
  publisher: "",
});
assert.deepEqual(parseTosecFilename("Numeric (1990)(3).zip"), {
  title: "Numeric",
  year: "1990",
  publisher: "",
});
assert.deepEqual(parseTosecFilename("Upper Zip (1985)(Ocean Software).ZIP"), {
  title: "Upper Zip",
  year: "1985",
  publisher: "Ocean Software",
});
assert.deepEqual(parseTosecFilename("Approx 198x (198x)(Demo Pub).zip"), {
  title: "Approx 198x",
  year: "",
  publisher: "Demo Pub",
});
assert.deepEqual(parseTosecFilename("Approx 199x (199x)(Demo Pub).zip"), {
  title: "Approx 199x",
  year: "",
  publisher: "Demo Pub",
});
assert.deepEqual(parseTosecFilename("Approx 200x (200x)(Demo Pub).zip"), {
  title: "Approx 200x",
  year: "",
  publisher: "Demo Pub",
});
assert.deepEqual(parseTosecFilename("Dated Month (1989-10)(Demo Pub).zip"), {
  title: "Dated Month",
  year: "1989",
  publisher: "Demo Pub",
});
assert.deepEqual(parseTosecFilename("Dated Day (1988-11-22)(Demo Pub).zip"), {
  title: "Dated Day",
  year: "1988",
  publisher: "Demo Pub",
});
assert.deepEqual(parseTosecFilename("Approx Marker (198x)(de).zip"), {
  title: "Approx Marker",
  year: "",
  publisher: "",
});
assert.deepEqual(parseTosecFilename("Approx Upper X (197X)(Pub).zip"), {
  title: "Approx Upper X",
  year: "",
  publisher: "Pub",
});
assert.deepEqual(parseTosecFilename("(1990)(Pub).zip"), {
  title: "",
  year: "1990",
  publisher: "Pub",
});

// pickTosecGames
const PREFIX = "Commodore C64 [TOSEC v2012-04-23]/Games/Commodore C64 - Games - [D64] (TOSEC-v2012-04-14_CM)/";
const tosecPaths = [
  PREFIX + "Bubble Bobble (1987)(Firebird)[a].zip",
  PREFIX + "Bubble Bobble (1987)(Firebird).zip",
  PREFIX + "Zed (1985)(A).zip",
  PREFIX + "Zed (1985)(AB).zip",
  PREFIX + "Yak (1985)(B).zip",
  PREFIX + "Yak (1985)(A).zip",
  PREFIX + "... (1987)(Pub).zip",
  PREFIX + "(1987)(Pub).zip",
  // Filtered out:
  "Commodore C64 [TOSEC v2012-04-23]/Applications/Commodore C64 - Applications - Test Disks (TOSEC-v2012-04-08_CM)/Bubble Bobble (1987)(Firebird).zip",
  PREFIX + "Some Game (1987)(Firebird).d64",
  "Commodore 64 [Other]/Games/Commodore C64 - Games - [D64]/Nope (1987)(Pub).zip",
  "Commodore C64 [TOSEC v2012-04-23]/Games/Commodore C64 - Games - [TAP] (TOSEC)/Tape Only (1987)(Pub).zip",
  "Commodore C64 [TOSEC v2012-04-23]/Games/Too (Deep)/Extra (Dir)/Deep Game (1987)(Pub).zip",
  "not-a-path",
];
const picked = pickTosecGames(tosecPaths);
assert.deepEqual(picked.map((row) => row.title), ["Bubble Bobble", "Yak", "Zed"]);
assert.equal(picked[0].zipPath, PREFIX + "Bubble Bobble (1987)(Firebird).zip");
assert.equal(picked[0].year, "1987");
assert.equal(picked[0].publisher, "Firebird");
assert.equal(picked[1].zipPath, PREFIX + "Yak (1985)(A).zip");
assert.equal(picked[2].zipPath, PREFIX + "Zed (1985)(A).zip");
assert.deepEqual(Object.keys(picked[0]).sort(), ["publisher", "title", "year", "zipPath"]);

// formatTosecTsv / parseTosecTsv round-trip
const tsvRows = [
  { zipPath: PREFIX + "A.zip", title: "Alpha\tGame", year: "1987", publisher: "Pub\nInc" },
  { zipPath: PREFIX + "B.zip", title: "Beta", year: "", publisher: "" },
];
const tsvText = formatTosecTsv(tsvRows);
assert.ok(tsvText.startsWith("zipPath\ttitle\tyear\tpublisher\n"));
assert.ok(tsvText.endsWith("\n"));
const parsedRows = parseTosecTsv(tsvText + "\n\n");
assert.deepEqual(parsedRows, [
  { zipPath: PREFIX + "A.zip", title: "Alpha Game", year: "1987", publisher: "Pub Inc" },
  { zipPath: PREFIX + "B.zip", title: "Beta", year: "", publisher: "" },
]);
assert.equal(formatTosecTsv([]), "zipPath\ttitle\tyear\tpublisher\n");

// parseHfTreeFiles
const hfItems = [
  { type: "file", path: "nes/Zelda.nes" },
  { type: "file", path: "nes/Mario.NES" },
  { type: "file", path: "nes/other/Metroid.nes" },
  { type: "file", path: "nes/.hidden.nes" },
  { type: "file", path: "nes/.nes" },
  { type: "file", path: "nes/readme.txt" },
  { type: "file", path: "nes/game.zip" },
  { type: "directory", path: "nes/subdir" },
  { type: "file", path: "snes/other.nes" },
  { type: "file", path: "nes/alpha.nes" },
  { type: "file", path: "nes/Zelda.nes" },
  { type: "file", path: "nes/../evil.nes" },
  { type: "file", path: "nes/sub/../evil.nes" },
  { type: "file", path: "nes/./dot.nes" },
  { type: "file", path: "nes//double.nes" },
  { type: "file", path: "/nes/abs.nes" },
  { type: "file", path: "nes/sub/.hidden/a.nes" },
  { type: "file", path: "nes/bad\\slash.nes" },
  { type: "file", path: "nes2/wrong-prefix.nes" },
  { type: "file", path: "bare.nes" },
  { type: "file", path: "nes/trailing/.nes" },
];
assert.deepEqual(parseHfTreeFiles(hfItems, "nes", [".nes", ".zip"]), [
  "Mario.NES",
  "Zelda.nes",
  "alpha.nes",
  "game.zip",
  "other/Metroid.nes",
]);
assert.deepEqual(parseHfTreeFiles(hfItems, "nes/", [".nes"]), [
  "Mario.NES",
  "Zelda.nes",
  "alpha.nes",
  "other/Metroid.nes",
]);
assert.deepEqual(parseHfTreeFiles([{ type: "file", path: "bare.nes" }], "nes", [".nes"]), []);
assert.deepEqual(parseHfTreeFiles([{ type: "file", path: "snes/other.nes" }], "nes", [".nes"]), []);
assert.deepEqual(parseHfTreeFiles([], "nes", [".nes"]), []);

// Empty dir targets the dataset root (e.g. luistiagos/gameboy stores .gb files at root).
const rootHfItems = [
  { type: "file", path: ".gitattributes" },
  { type: "file", path: "Tetris (World).gb" },
  { type: "file", path: "Pokemon Red (USA).gb" },
  { type: "directory", path: "subdir" },
  { type: "file", path: "subdir/Nested.gb" },
  { type: "file", path: ".hidden.gb" },
  { type: "file", path: "notes.txt" },
  { type: "file", path: "/absolute.gb" },
];
assert.deepEqual(parseHfTreeFiles(rootHfItems, "", [".gb"]), [
  "Pokemon Red (USA).gb",
  "Tetris (World).gb",
  "subdir/Nested.gb",
]);
assert.deepEqual(parseHfTreeFiles(rootHfItems, ".", [".gb"]), [
  "Pokemon Red (USA).gb",
  "Tetris (World).gb",
  "subdir/Nested.gb",
]);

// Internet Archive zip-view listing extraction, picking, and TSV round-trip.
const archiveHtml = `
<table>
  <tr><td><a href="//archive.org/download/item/Archive%20v2.0.zip/Archive%20v2.0%2FWorking%2FAlpha%20%26%20Beta%20%28CD%20DOS%29.zip">Archive v2.0/Working/Alpha &amp; Beta (CD DOS).zip</a><td><td>2018-05-07 14:56<td id="size">123456</tr>
  <tr><td><a href="//archive.org/download/item/Archive%20v2.0.zip/Archive%20v2.0%2FWorking%2FZeta%20%28Floppy%29.zip">Archive v2.0/Working/Zeta (Floppy).zip</a><td><td>2018-05-07 14:56<td id="size">654321</tr>
  <tr><td><a href="//archive.org/download/item/Archive%20v2.0.zip/Archive%20v2.0%2FAlternate%20Languages%2FAlpha%20%28French%29.zip">Archive v2.0/Alternate Languages/Alpha (French).zip</a><td><td>2018-05-07 14:56<td id="size">9999</tr>
  <tr><td><a href="//archive.org/download/item/Archive%20v2.0.zip/Archive%20v2.0%2FWorking%2FNoSize.zip">Archive v2.0/Working/NoSize.zip</a><td><td>2018-05-07 14:56<td></tr>
  <tr><td><a href="//archive.org/download/item/Archive%20v2.0.zip/Archive%20v2.0%2FWorking%2FReadme.txt">Archive v2.0/Working/Readme.txt</a><td><td>2018-05-07 14:56<td id="size">10</tr>
</table>`;
const archiveRows = extractArchiveZipViewRows(archiveHtml);
assert.deepEqual(archiveRows, [
  { zipPath: "Archive v2.0/Working/Alpha & Beta (CD DOS).zip", sizeBytes: 123456 },
  { zipPath: "Archive v2.0/Working/Zeta (Floppy).zip", sizeBytes: 654321 },
  { zipPath: "Archive v2.0/Alternate Languages/Alpha (French).zip", sizeBytes: 9999 },
]);
assert.deepEqual(pickArchiveZipGames(archiveRows, { folder: "Working" }), [
  { zipPath: "Archive v2.0/Working/Alpha & Beta (CD DOS).zip", title: "Alpha & Beta (CD DOS)", sizeBytes: 123456 },
  { zipPath: "Archive v2.0/Working/Zeta (Floppy).zip", title: "Zeta (Floppy)", sizeBytes: 654321 },
]);
assert.equal(pickArchiveZipGames(archiveRows, { folder: "Missing" }).length, 0);
assert.equal(archivePathMatchesFolder("Archive v2.0/Working/Game.zip", "Working"), true);
assert.equal(archivePathMatchesFolder("Working/Game.zip", "Working"), true);
assert.equal(archivePathMatchesFolder("Archive v2.0/Working/Sub/Game.zip", "Working"), true);
assert.equal(archivePathMatchesFolder("Archive v2.0/Other/Working/Game.zip", "Working"), false);
assert.equal(archivePathMatchesFolder("Archive v2.0/Other/Game.zip", "Working"), false);
assert.equal(archivePathMatchesFolder("Archive v2.0/Working/Game.zip", ""), true);
assert.deepEqual(extractArchiveZipViewRows(""), []);
const archiveTsv = formatArchiveZipTsv(pickArchiveZipGames(archiveRows, { folder: "Working" }));
assert.ok(archiveTsv.startsWith("zipPath\ttitle\tsizeBytes\n"));
assert.deepEqual(parseArchiveZipTsv(archiveTsv + "\n"), [
  { zipPath: "Archive v2.0/Working/Alpha & Beta (CD DOS).zip", title: "Alpha & Beta (CD DOS)", sizeBytes: 123456 },
  { zipPath: "Archive v2.0/Working/Zeta (Floppy).zip", title: "Zeta (Floppy)", sizeBytes: 654321 },
]);
assert.equal(MAX_ARCHIVE_ZIP_BYTES, 2 * 1024 * 1024 * 1024);

console.log("rom-sources tests passed");
