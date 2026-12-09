const messages = {
  zh_cn: {
    typeLabel: "Markdown",
    edit: "继续编辑",
    preview: "预览",
    bold: "加粗",
    italic: "斜体",
    code: "代码",
    reply: "回复消息 {id}",
    input: "Markdown 编辑器",
    placeholder: "支持 Markdown：# 标题、**加粗**、*斜体*、`代码`、```代码块```、列表、[链接](https://...)",
    empty: "暂无内容可预览",
    sending: "发送中…",
    send: "发送（Ctrl/⌘ + Enter）",
  },
  en_us: {
    typeLabel: "Markdown",
    edit: "Continue editing",
    preview: "Preview",
    bold: "Bold",
    italic: "Italic",
    code: "Code",
    reply: "Replying to message {id}",
    input: "Markdown editor",
    placeholder: "Markdown supported: # Heading, **bold**, *italic*, `code`, ```code block```, lists, [link](https://...)",
    empty: "Nothing to preview",
    sending: "Sending…",
    send: "Send (Ctrl/⌘ + Enter)",
  },
};

export function translate(lang: string | undefined, key: keyof typeof messages.zh_cn, id?: string): string {
  const locale = /^en(?:[-_]|$)/i.test(lang?.trim() ?? "") ? "en_us" : "zh_cn";
  return id === undefined ? messages[locale][key] : messages[locale][key].replace("{id}", () => id);
}
