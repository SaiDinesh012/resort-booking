const sanitizeHtml = require("sanitize-html");

const RICH_TEXT_OPTIONS = {
  allowedTags: [
    "h1", "h2", "h3", "h4", "h5", "h6",
    "p", "br", "hr",
    "strong", "b", "em", "i", "u", "s", "sub", "sup", "mark",
    "blockquote", "pre", "code",
    "ul", "ol", "li",
    "a", "img", "figure", "figcaption",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td", "colgroup", "col",
    "div", "span",
  ],
  allowedAttributes: {
    a: ["href", "name", "target", "rel", "title"],
    img: ["src", "alt", "title", "width", "height", "class"],
    figure: ["class"],
    figcaption: ["class"],
    table: ["class", "style"],
    th: ["colspan", "rowspan", "style"],
    td: ["colspan", "rowspan", "style"],
    col: ["style", "span"],
    p: ["style", "class"],
    h1: ["style", "class"],
    h2: ["style", "class"],
    h3: ["style", "class"],
    h4: ["style", "class"],
    div: ["style", "class"],
    span: ["style", "class"],
  },
  allowedStyles: {
    "*": {
      "text-align": [/^left$/, /^right$/, /^center$/, /^justify$/],
      width: [/^\d+(px|%)$/],
    },
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: {
    img: ["http", "https", "data"],
  },
  transformTags: {
    a: (tagName, attribs) => {
      const nextAttribs = { ...attribs };
      if (nextAttribs.target === "_blank") {
        nextAttribs.rel = "noopener noreferrer";
      }
      return { tagName: "a", attribs: nextAttribs };
    },
  },
};

function sanitizeRichText(dirtyHtml) {
  if (!dirtyHtml || typeof dirtyHtml !== "string") return "";
  return sanitizeHtml(dirtyHtml, RICH_TEXT_OPTIONS).trim();
}

function sanitizePlainText(input) {
  if (!input || typeof input !== "string") return "";
  return sanitizeHtml(input, { allowedTags: [], allowedAttributes: {} }).trim();
}

module.exports = {
  sanitizeRichText,
  sanitizePlainText,
  RICH_TEXT_OPTIONS,
};
