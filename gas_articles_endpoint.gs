const SPREADSHEET_ID = "10DNHX8T1T4XxE-I8YskaIVYxJePKT1-a5a1B5n-MGzw";
const SHEET_NAME = "Articles";
const SHARED_TOKEN = "onogoro2026";

const SHEET_COLUMNS = [
  "ID",
  "time",
  "theme",
  "frame_type",
  "post_style",
  "title",
  "pmid",
  "doi_or_url",
  "journal",
  "publication_year",
  "summary",
  "interpretation",
  "post_content",
  "factcheck_status",
  "caution_note",
  "投稿"
];

function ensureHeader_(sheet) {
  const header = sheet.getRange(1, 1, 1, SHEET_COLUMNS.length).getValues()[0];
  const same = SHEET_COLUMNS.every((name, index) => header[index] === name);
  if (!same) {
    sheet.getRange(1, 1, 1, SHEET_COLUMNS.length).setValues([SHEET_COLUMNS]);
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSheet_() {
  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = spreadsheet.getSheetByName(SHEET_NAME) || spreadsheet.insertSheet(SHEET_NAME);
  ensureHeader_(sheet);
  return sheet;
}

function getExistingPmids_(sheet) {
  const pmidIndex = SHEET_COLUMNS.indexOf("pmid") + 1;
  if (pmidIndex < 1 || sheet.getLastRow() < 2) return new Set();

  const values = sheet
    .getRange(2, pmidIndex, sheet.getLastRow() - 1, 1)
    .getValues()
    .flat()
    .map((value) => String(value || "").trim())
    .filter(Boolean);

  return new Set(values);
}

function findDuplicatePmidsInPayload_(articles) {
  const seen = new Set();
  const duplicates = new Set();

  articles.forEach((article) => {
    const pmid = String(article.pmid || "").trim();
    if (!pmid) return;
    if (seen.has(pmid)) duplicates.add(pmid);
    seen.add(pmid);
  });

  return [...duplicates];
}

function validateArticles_(articles) {
  const errors = [];

  articles.forEach((article, index) => {
    const rowNumber = index + 1;
    if (!article || typeof article !== "object" || Array.isArray(article)) {
      errors.push(`articles[${index}] must be an object`);
      return;
    }

    const title = String(article.title || "").trim();
    const pmid = String(article.pmid || "").trim();
    const doiOrUrl = String(article.doi_or_url || "").trim();

    if (!title) {
      errors.push(`articles[${index}].title is required`);
    }

    if (!pmid && !doiOrUrl) {
      errors.push(`articles[${index}] requires pmid or doi_or_url`);
    }

    if (article.publication_year !== "" && article.publication_year != null) {
      const year = Number(article.publication_year);
      if (!Number.isFinite(year)) {
        errors.push(`articles[${index}].publication_year must be numeric if provided`);
      }
    }

    if (!String(article.ID || "").trim()) {
      errors.push(`articles[${index}].ID is recommended for traceability`);
    }

    if (!String(article.time || "").trim()) {
      errors.push(`articles[${index}].time is recommended for traceability`);
    }
  });

  return errors;
}

function doGet() {
  return jsonResponse_({
    ok: true,
    message: "GAS is running",
    required_top_level_keys: ["token", "articles"],
    columns: SHEET_COLUMNS,
    notes: [
      "articles must be an array of objects",
      "each article should use the same keys as columns",
      "pmid or doi_or_url is required for each article",
      "duplicate pmids are rejected"
    ],
    example_payload: {
      token: "onogoro2026",
      articles: [
        {
          ID: "xpost-20260325-01",
          time: "2026-03-25T08:39:40+09:00",
          theme: "意味は行為の前にあるのか，行為のなかで育つのか",
          frame_type: "概念拡張系",
          post_style: "一言洞察型",
          title: "Example title",
          pmid: "33891209",
          doi_or_url: "https://pubmed.ncbi.nlm.nih.gov/33891209/",
          journal: "J Behav Med",
          publication_year: 2021,
          summary: "summary",
          interpretation: "interpretation",
          post_content: "post",
          factcheck_status: "OK",
          caution_note: "",
          投稿: "post"
        }
      ]
    }
  });
}

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");

    if (payload.token !== SHARED_TOKEN) {
      return jsonResponse_({ ok: false, message: "unauthorized" });
    }

    const articles = payload.articles;
    if (!Array.isArray(articles)) {
      return jsonResponse_({
        ok: false,
        message: "invalid request: articles must be an array"
      });
    }

    if (articles.length === 0) {
      return jsonResponse_({
        ok: false,
        message: "invalid request: articles is empty"
      });
    }

    const validationErrors = validateArticles_(articles);
    if (validationErrors.length > 0) {
      return jsonResponse_({
        ok: false,
        message: "validation error",
        errors: validationErrors
      });
    }

    const duplicatePmidsInPayload = findDuplicatePmidsInPayload_(articles);
    if (duplicatePmidsInPayload.length > 0) {
      return jsonResponse_({
        ok: false,
        message: "duplicate pmid in payload",
        duplicates: duplicatePmidsInPayload
      });
    }

    const sheet = getSheet_();
    const existingPmids = getExistingPmids_(sheet);
    const duplicatePmidsInSheet = articles
      .map((article) => String(article.pmid || "").trim())
      .filter((pmid) => pmid && existingPmids.has(pmid));

    if (duplicatePmidsInSheet.length > 0) {
      return jsonResponse_({
        ok: false,
        message: "duplicate pmid already exists in sheet",
        duplicates: [...new Set(duplicatePmidsInSheet)]
      });
    }

    const rows = articles.map((article) =>
      SHEET_COLUMNS.map((column) => {
        const value = article[column];
        return value == null ? "" : value;
      })
    );

    sheet
      .getRange(sheet.getLastRow() + 1, 1, rows.length, SHEET_COLUMNS.length)
      .setValues(rows);

    return jsonResponse_({
      ok: true,
      appended: rows.length
    });
  } catch (error) {
    return jsonResponse_({
      ok: false,
      message: String(error)
    });
  }
}
