(() => {
  var __defProp = Object.defineProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

  // packages/adapter-chatgpt/dist/index.js
  var dist_exports = {};
  __export(dist_exports, {
    conversationIdFromUrl: () => conversationIdFromUrl,
    extract: () => extract,
    id: () => id,
    inject: () => inject,
    mapChatGptConversation: () => mapChatGptConversation,
    matches: () => matches
  });

  // packages/core/dist/archive.js
  var CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++)
        c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(data) {
    let c = 4294967295;
    for (let i = 0; i < data.length; i++)
      c = CRC_TABLE[(c ^ data[i]) & 255] ^ c >>> 8;
    return (c ^ 4294967295) >>> 0;
  }
  function createZip(entries) {
    const enc = new TextEncoder();
    const chunks = [];
    const central = [];
    let offset = 0;
    const u16 = (v) => new Uint8Array([v & 255, v >> 8 & 255]);
    const u32 = (v) => new Uint8Array([v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24 & 255]);
    for (const e of entries) {
      const name = enc.encode(e.path);
      const data = enc.encode(e.content);
      const crc = crc32(data);
      const local = [u32(67324752), u16(20), u16(2048), u16(0), u16(0), u16(0), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), name];
      const headSize = local.reduce((s, c) => s + c.length, 0);
      central.push(...[
        u32(33639248),
        u16(20),
        u16(20),
        u16(2048),
        u16(0),
        u16(0),
        u16(0),
        u32(crc),
        u32(data.length),
        u32(data.length),
        u16(name.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        name
      ]);
      chunks.push(...local, data);
      offset += headSize + data.length;
    }
    const centralStart = offset;
    const centralSize = central.reduce((s, c) => s + c.length, 0);
    const end = [u32(101010256), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(centralSize), u32(centralStart), u16(0)];
    const all = [...chunks, ...central, ...end];
    const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
    let p = 0;
    for (const c of all) {
      out.set(c, p);
      p += c.length;
    }
    return out;
  }

  // packages/core/dist/handoff.js
  function buildArchiveEntries(conv) {
    const entries = [
      { path: "manifest.json", content: JSON.stringify(conv.manifest, null, 2) }
    ];
    conv.messages.forEach((m, i) => {
      entries.push({ path: `messages/${String(i + 1).padStart(4, "0")}.json`, content: JSON.stringify(m, null, 2) });
    });
    conv.branches.forEach((b, bi) => {
      b.messages.forEach((m, mi) => {
        entries.push({ path: `branches/branch-${bi + 1}/${String(mi + 1).padStart(4, "0")}.json`, content: JSON.stringify(m, null, 2) });
      });
    });
    entries.push({
      path: "attachments/index.json",
      content: JSON.stringify(conv.messages.flatMap((m) => m.attachments), null, 2)
    });
    return entries;
  }
  function buildHandoffPrompt(conv) {
    const parts = [
      `The attached file (${conv.manifest.conversationId}.aictx.zip) is a complete archive of a conversation I had with ${conv.manifest.sourcePlatform}.`,
      `It contains ${conv.manifest.messageCount} messages` + (conv.manifest.attachmentCount > 0 ? ` and references ${conv.manifest.attachmentCount} attachment(s).` : ".") + (conv.branches.length > 0 ? ` It also includes ${conv.branches.length} alternate branch(es) I explored.` : ""),
      "Please read the archive, treat it as our shared conversation history so far, and continue from the last message. Confirm your understanding in one short paragraph before answering my next message."
    ];
    return parts.join(" ");
  }

  // packages/core/dist/index.js
  async function hashContent(content) {
    const data = new TextEncoder().encode(content);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function buildConversation(opts) {
    const messages = [];
    for (let i = 0; i < opts.messages.length; i++) {
      const m = opts.messages[i];
      messages.push({
        id: m.id ?? `m${i + 1}`,
        parentId: m.parentId !== void 0 ? m.parentId : i === 0 ? null : `m${i}`,
        role: m.role,
        content: m.content,
        createdAt: m.createdAt ?? null,
        attachments: m.attachments ?? [],
        checksumSha256: await hashContent(m.content)
      });
    }
    const attachments = messages.flatMap((m) => m.attachments);
    return {
      manifest: {
        format: "aictx",
        formatVersion: 1,
        sourcePlatform: opts.sourcePlatform,
        conversationId: opts.conversationId,
        title: opts.title ?? null,
        messageCount: messages.length,
        attachmentCount: attachments.length,
        missingAttachmentCount: attachments.filter((a) => !a.archivePath).length,
        exportedAt: (/* @__PURE__ */ new Date(0)).toISOString()
      },
      messages,
      branches: []
    };
  }
  async function injectArchive(conv, hooks) {
    const zip = createZip(buildArchiveEntries(conv));
    const prompt = buildHandoffPrompt(conv);
    const filename = `${conv.manifest.conversationId}.aictx.zip`;
    const archiveUploaded = hooks.uploadArchive ? await hooks.uploadArchive(filename, zip) : false;
    const promptPlaced = hooks.pastePrompt ? await hooks.pastePrompt(prompt) : false;
    return {
      ok: archiveUploaded && promptPlaced,
      archiveUploaded,
      promptPlaced,
      deliveredMessages: conv.manifest.messageCount,
      undeliverableAttachments: conv.messages.flatMap((m) => m.attachments).filter((a) => !a.archivePath).map((a) => a.filename)
    };
  }

  // packages/adapter-chatgpt/dist/index.js
  var id = "chatgpt";
  function matches(url) {
    return /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//.test(url);
  }
  function conversationIdFromUrl(url) {
    const m = url.match(/\/c\/([0-9a-f-]{36})/i) ?? url.match(/\/c\/([0-9a-z-]+)/i);
    return m ? m[1] : null;
  }
  function roleOf(raw) {
    const r = raw?.author?.role;
    if (r === "user" || r === "assistant" || r === "system")
      return r;
    if (r === "tool")
      return "tool_result";
    return "assistant";
  }
  async function mapNode(node) {
    const raw = node.message;
    if (!raw || !raw.content)
      return null;
    const parts = raw.content.parts ?? [];
    const textParts = [];
    const attachments = [];
    for (const p of parts) {
      if (typeof p === "string")
        textParts.push(p);
      else if (p && typeof p === "object" && p.content_type === "asset_pointer" && p.asset_pointer) {
        attachments.push({
          id: p.asset_pointer,
          filename: p.asset_pointer.replace(/^.*\//, ""),
          mimeType: "application/octet-stream",
          byteSize: null
        });
      }
    }
    for (const a of raw.metadata?.attachments ?? []) {
      attachments.push({
        id: a.id ?? a.name ?? "unknown",
        filename: a.name ?? "attachment",
        mimeType: a.mime_type ?? "application/octet-stream",
        byteSize: a.size ?? null
      });
    }
    const content = textParts.join("\n");
    return {
      id: raw.id ?? node.id,
      parentId: node.parent,
      role: raw.metadata?.is_visually_hidden_from_conversation ? "system" : roleOf(raw),
      content,
      createdAt: raw.create_time ? new Date(raw.create_time * 1e3).toISOString() : null,
      model: raw.metadata?.model_slug,
      attachments,
      checksumSha256: await hashContent(content)
    };
  }
  async function mainLine(mapping, currentNode) {
    const chain = [];
    let cur = currentNode;
    while (cur && mapping[cur]) {
      chain.unshift(mapping[cur]);
      cur = mapping[cur].parent;
    }
    const out = [];
    for (const n of chain) {
      const m = await mapNode(n);
      if (m)
        out.push(m);
    }
    return out;
  }
  async function branches(mapping, mainIds) {
    const leaves = Object.values(mapping).filter((n) => n.message && (n.children ?? []).length === 0);
    const out = [];
    for (const leaf of leaves) {
      if (mainIds.has(leaf.id))
        continue;
      const chain = [];
      let cur = leaf;
      let forkAt = null;
      while (cur) {
        if (mainIds.has(cur.id)) {
          forkAt = cur.id;
          break;
        }
        chain.unshift(cur);
        cur = cur.parent ? mapping[cur.parent] : void 0;
      }
      const msgs = [];
      for (const n of chain) {
        const m = await mapNode(n);
        if (m)
          msgs.push(m);
      }
      if (msgs.length && forkAt)
        out.push({ forkAtMessageId: forkAt, messages: msgs, kind: "other" });
    }
    return out;
  }
  async function mapChatGptConversation(raw) {
    const currentNode = raw.current_node ?? Object.keys(raw.mapping).find((k) => (raw.mapping[k].children ?? []).length === 0);
    if (!currentNode)
      throw new Error("adapter-chatgpt: no current_node in conversation");
    const messages = await mainLine(raw.mapping, currentNode);
    const mainIds = new Set(messages.map((m) => m.id));
    const brs = await branches(raw.mapping, mainIds);
    const attachments = messages.flatMap((m) => m.attachments);
    const manifest = {
      format: "aictx",
      formatVersion: 1,
      sourcePlatform: "chatgpt",
      conversationId: raw.conversation_id ?? currentNode,
      title: raw.title ?? null,
      messageCount: messages.length,
      attachmentCount: attachments.length,
      missingAttachmentCount: attachments.filter((a) => !a.archivePath).length,
      exportedAt: (/* @__PURE__ */ new Date(0)).toISOString()
      // caller overrides; deterministic for tests
    };
    return { manifest, messages, branches: brs };
  }
  async function extract(ctx) {
    const idFromUrl = conversationIdFromUrl(ctx.url);
    if (!idFromUrl)
      throw new Error("adapter-chatgpt: no conversation id in URL (open a chat first)");
    const fetchFn = ctx.fetchFn ?? globalThis.fetch;
    if (!fetchFn)
      throw new Error("adapter-chatgpt: fetch is unavailable in this context");
    const res = await fetchFn(`/backend-api/conversation/${idFromUrl}`, {
      credentials: "include",
      headers: { accept: "application/json" }
    });
    if (!res.ok)
      throw new Error(`adapter-chatgpt: backend-api returned ${res.status}`);
    const raw = await res.json();
    const conv = await mapChatGptConversation(raw);
    conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
    return conv;
  }
  async function inject(_conv, _ctx) {
    throw new Error("adapter-chatgpt: inject() not implemented yet");
  }

  // packages/adapter-claude/dist/index.js
  var dist_exports2 = {};
  __export(dist_exports2, {
    conversationIdFromUrl: () => conversationIdFromUrl2,
    extract: () => extract2,
    id: () => id2,
    inject: () => injectArchive,
    mapClaudeConversation: () => mapClaudeConversation,
    matches: () => matches2
  });
  var id2 = "claude";
  function matches2(url) {
    return /^https:\/\/claude\.ai\//.test(url);
  }
  function conversationIdFromUrl2(url) {
    const m = url.match(/\/chat\/([0-9a-f-]{36})/i) ?? url.match(/\/chat\/([0-9a-z-]+)/i);
    return m ? m[1] : null;
  }
  var ROOT_PARENT = "00000000-0000-0000-0000-000000000000";
  function roleOf2(sender) {
    if (sender === "human")
      return "user";
    if (sender === "assistant")
      return "assistant";
    if (sender === "tool")
      return "tool_result";
    return "assistant";
  }
  async function mapMessage(raw) {
    let content = raw.text ?? "";
    if (!content && raw.content) {
      content = raw.content.filter((b) => b.type === "text" && b.text).map((b) => b.text).join("\n");
    }
    const attachments = [];
    for (const a of raw.attachments ?? []) {
      attachments.push({ id: a.id ?? a.file_name ?? "unknown", filename: a.file_name ?? "attachment", mimeType: a.file_type ?? "application/octet-stream", byteSize: a.file_size ?? null });
    }
    for (const f of raw.files ?? []) {
      attachments.push({ id: f.uuid ?? f.file_name ?? "unknown", filename: f.file_name ?? "file", mimeType: "application/octet-stream", byteSize: null });
    }
    return {
      id: raw.uuid,
      parentId: raw.parent_message_uuid && raw.parent_message_uuid !== ROOT_PARENT ? raw.parent_message_uuid : null,
      role: roleOf2(raw.sender),
      content,
      createdAt: raw.created_at ?? null,
      attachments,
      checksumSha256: await hashContent(content)
    };
  }
  async function mapClaudeConversation(raw) {
    const byId = new Map(raw.chat_messages.map((m) => [m.uuid, m]));
    const childCount = /* @__PURE__ */ new Map();
    for (const m of raw.chat_messages) {
      const p = m.parent_message_uuid;
      if (p && p !== ROOT_PARENT)
        childCount.set(p, (childCount.get(p) ?? 0) + 1);
    }
    const leafId = raw.current_leaf_message_uuid ?? raw.chat_messages[raw.chat_messages.length - 1]?.uuid;
    if (!leafId)
      throw new Error("adapter-claude: empty conversation");
    const chain = [];
    let cur = byId.get(leafId);
    while (cur) {
      chain.unshift(cur);
      const p = cur.parent_message_uuid;
      cur = p && p !== ROOT_PARENT ? byId.get(p) : void 0;
    }
    const messages = [];
    for (const m of chain)
      messages.push(await mapMessage(m));
    const mainIds = new Set(messages.map((m) => m.id));
    const branches2 = [];
    for (const m of raw.chat_messages) {
      if ((childCount.get(m.uuid) ?? 0) > 0 || mainIds.has(m.uuid))
        continue;
      const bchain = [];
      let forkAt = null;
      let c = m;
      while (c) {
        if (mainIds.has(c.uuid)) {
          forkAt = c.uuid;
          break;
        }
        bchain.unshift(c);
        const p = c.parent_message_uuid;
        c = p && p !== ROOT_PARENT ? byId.get(p) : void 0;
      }
      const bmsgs = [];
      for (const bm of bchain)
        bmsgs.push(await mapMessage(bm));
      if (bmsgs.length && forkAt)
        branches2.push({ forkAtMessageId: forkAt, messages: bmsgs, kind: "other" });
    }
    const attachments = messages.flatMap((m) => m.attachments);
    const manifest = {
      format: "aictx",
      formatVersion: 1,
      sourcePlatform: "claude",
      conversationId: raw.uuid ?? leafId,
      title: raw.name ?? null,
      messageCount: messages.length,
      attachmentCount: attachments.length,
      missingAttachmentCount: attachments.filter((a) => !a.archivePath).length,
      exportedAt: (/* @__PURE__ */ new Date(0)).toISOString()
    };
    return { manifest, messages, branches: branches2 };
  }
  async function extract2(ctx) {
    const convId = conversationIdFromUrl2(ctx.url);
    if (!convId)
      throw new Error("adapter-claude: no conversation id in URL (open a chat first)");
    const fetchFn = ctx.fetchFn ?? globalThis.fetch;
    if (!fetchFn)
      throw new Error("adapter-claude: fetch is unavailable in this context");
    const orgsRes = await fetchFn("/api/organizations", { credentials: "include", headers: { accept: "application/json" } });
    if (!orgsRes.ok)
      throw new Error(`adapter-claude: /api/organizations returned ${orgsRes.status}`);
    const orgs = await orgsRes.json();
    if (!orgs.length)
      throw new Error("adapter-claude: no organizations on this account");
    const res = await fetchFn(`/api/organizations/${orgs[0].uuid}/chat_conversations/${convId}?tree=True`, {
      credentials: "include",
      headers: { accept: "application/json" }
    });
    if (!res.ok)
      throw new Error(`adapter-claude: chat_conversations returned ${res.status}`);
    const raw = await res.json();
    const conv = await mapClaudeConversation(raw);
    conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
    return conv;
  }

  // packages/adapter-grok/dist/index.js
  var dist_exports3 = {};
  __export(dist_exports3, {
    conversationIdFromUrl: () => conversationIdFromUrl3,
    domSelectors: () => domSelectors,
    extract: () => extract3,
    id: () => id3,
    inject: () => injectArchive,
    mapGrokConversation: () => mapGrokConversation,
    matches: () => matches3
  });
  var id3 = "grok";
  function matches3(url) {
    return /^https:\/\/(grok\.com|x\.ai)\//.test(url);
  }
  function conversationIdFromUrl3(url) {
    const m = url.match(/\/c\/([0-9a-z-]+)/i);
    return m ? m[1] : null;
  }
  var domSelectors = {
    user: '[data-testid="user-message"], .user-message',
    assistant: '[data-testid="assistant-message"], .assistant-message, .response-content'
  };
  async function mapGrokConversation(raw, conversationId) {
    const msgs = (raw.responses ?? []).map((r) => ({
      id: r.responseId,
      parentId: r.parentResponseId ?? null,
      role: r.sender === "human" ? "user" : "assistant",
      content: r.message ?? "",
      createdAt: r.createTime ?? null,
      attachments: (r.fileAttachments ?? []).map((f) => ({ id: f.fileName ?? "file", filename: f.fileName ?? "file", mimeType: "application/octet-stream", byteSize: null }))
    }));
    return buildConversation({ sourcePlatform: id3, conversationId, messages: msgs });
  }
  async function extract3(ctx) {
    const convId = conversationIdFromUrl3(ctx.url) ?? "unknown";
    const fetchFn = ctx.fetchFn ?? globalThis.fetch;
    if (fetchFn) {
      try {
        const res = await fetchFn(`/rest/app-chat/conversations/${convId}`, { credentials: "include", headers: { accept: "application/json" } });
        if (res.ok) {
          const conv = await mapGrokConversation(await res.json(), convId);
          conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
          return conv;
        }
      } catch {
      }
    }
    if (ctx.domScrape) {
      const conv = await buildConversation({ sourcePlatform: id3, conversationId: convId, messages: ctx.domScrape(domSelectors) });
      conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
      return conv;
    }
    throw new Error("adapter-grok: API failed and no DOM scrape hook available");
  }

  // packages/adapter-deepseek/dist/index.js
  var dist_exports4 = {};
  __export(dist_exports4, {
    conversationIdFromUrl: () => conversationIdFromUrl4,
    domSelectors: () => domSelectors2,
    extract: () => extract4,
    id: () => id4,
    inject: () => injectArchive,
    mapDeepSeekConversation: () => mapDeepSeekConversation,
    matches: () => matches4
  });
  var id4 = "deepseek";
  function matches4(url) {
    return /^https:\/\/(chat\.)?deepseek\.com\//.test(url);
  }
  function conversationIdFromUrl4(url) {
    const m = url.match(/\/a\/chat\/s\/([0-9a-z-]+)/i) ?? url.match(/\/chat\/([0-9a-z-]+)/i);
    return m ? m[1] : null;
  }
  var domSelectors2 = {
    user: '.message-item-user, [class*="user-message"]',
    assistant: '.message-item-assistant, [class*="assistant-message"], .markdown-body'
  };
  async function mapDeepSeekConversation(raw, conversationId) {
    const msgs = (raw.data?.biz_data?.chat_messages ?? []).map((m, i) => ({
      id: m.message_id ?? `m${i + 1}`,
      role: m.role === "USER" ? "user" : "assistant",
      content: m.content ?? "",
      createdAt: m.inserted_at ? new Date(m.inserted_at * 1e3).toISOString() : null,
      attachments: (m.files ?? []).map((f) => ({ id: f.file_name ?? "file", filename: f.file_name ?? "file", mimeType: "application/octet-stream", byteSize: f.file_size ?? null }))
    }));
    return buildConversation({ sourcePlatform: id4, conversationId, messages: msgs });
  }
  async function extract4(ctx) {
    const convId = conversationIdFromUrl4(ctx.url) ?? "unknown";
    const fetchFn = ctx.fetchFn ?? globalThis.fetch;
    if (fetchFn) {
      try {
        const res = await fetchFn(`/api/v0/chat_session/fetch_page?chat_session_id=${convId}`, { credentials: "include", headers: { accept: "application/json" } });
        if (res.ok) {
          const conv = await mapDeepSeekConversation(await res.json(), convId);
          conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
          return conv;
        }
      } catch {
      }
    }
    if (ctx.domScrape) {
      const conv = await buildConversation({ sourcePlatform: id4, conversationId: convId, messages: ctx.domScrape(domSelectors2) });
      conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
      return conv;
    }
    throw new Error("adapter-deepseek: API failed and no DOM scrape hook available");
  }

  // packages/adapter-kimi/dist/index.js
  var dist_exports5 = {};
  __export(dist_exports5, {
    conversationIdFromUrl: () => conversationIdFromUrl5,
    domSelectors: () => domSelectors3,
    extract: () => extract5,
    id: () => id5,
    inject: () => injectArchive,
    mapKimiConversation: () => mapKimiConversation,
    matches: () => matches5
  });
  var id5 = "kimi";
  function matches5(url) {
    return /^https:\/\/(www\.)?(kimi\.com|kimi\.moonshot\.cn)\//.test(url);
  }
  function conversationIdFromUrl5(url) {
    const m = url.match(/\/chat\/([0-9a-z-]+)/i);
    return m ? m[1] : null;
  }
  var domSelectors3 = {
    user: '[class*="user-message"], .chat-item-user',
    assistant: '[class*="assistant-message"], .chat-item-assistant, .markdown'
  };
  async function mapKimiConversation(raw, conversationId) {
    const msgs = (raw.items ?? []).map((it, i) => ({
      id: `m${i + 1}`,
      role: it.role === "user" ? "user" : "assistant",
      content: it.content ?? (it.blocks ?? []).map((b) => b.text ?? "").join("\n"),
      attachments: (it.files ?? []).map((f) => ({ id: f.name ?? "file", filename: f.name ?? "file", mimeType: "application/octet-stream", byteSize: f.size ?? null }))
    }));
    return buildConversation({ sourcePlatform: id5, conversationId, messages: msgs });
  }
  async function extract5(ctx) {
    const convId = conversationIdFromUrl5(ctx.url) ?? "unknown";
    const fetchFn = ctx.fetchFn ?? globalThis.fetch;
    if (fetchFn) {
      try {
        const res = await fetchFn(`/api/chat/${convId}/segment/scroll`, { credentials: "include", headers: { accept: "application/json" } });
        if (res.ok) {
          const conv = await mapKimiConversation(await res.json(), convId);
          conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
          return conv;
        }
      } catch {
      }
    }
    if (ctx.domScrape) {
      const conv = await buildConversation({ sourcePlatform: id5, conversationId: convId, messages: ctx.domScrape(domSelectors3) });
      conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
      return conv;
    }
    throw new Error("adapter-kimi: API failed and no DOM scrape hook available");
  }

  // packages/adapter-doubao/dist/index.js
  var dist_exports6 = {};
  __export(dist_exports6, {
    conversationIdFromUrl: () => conversationIdFromUrl6,
    domSelectors: () => domSelectors4,
    extract: () => extract6,
    id: () => id6,
    inject: () => injectArchive,
    matches: () => matches6
  });
  var id6 = "doubao";
  function matches6(url) {
    return /^https:\/\/(www\.)?doubao\.com\//.test(url);
  }
  function conversationIdFromUrl6(url) {
    const m = url.match(/\/chat\/([0-9a-z-]+)/i);
    return m ? m[1] : null;
  }
  var domSelectors4 = {
    user: '[class*="user-message"], [data-testid*="user"]',
    assistant: '[class*="bot-message"], [class*="assistant"], [data-testid*="assistant"]'
  };
  async function extract6(ctx) {
    if (!ctx.domScrape)
      throw new Error("adapter-doubao: DOM-scrape-only adapter needs the in-page scrape hook");
    const conv = await buildConversation({
      sourcePlatform: id6,
      conversationId: conversationIdFromUrl6(ctx.url) ?? "unknown",
      messages: ctx.domScrape(domSelectors4)
    });
    conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
    return conv;
  }

  // packages/adapter-yuanbao/dist/index.js
  var dist_exports7 = {};
  __export(dist_exports7, {
    conversationIdFromUrl: () => conversationIdFromUrl7,
    domSelectors: () => domSelectors5,
    extract: () => extract7,
    id: () => id7,
    inject: () => injectArchive,
    matches: () => matches7
  });
  var id7 = "yuanbao";
  function matches7(url) {
    return /^https:\/\/yuanbao\.tencent\.com\//.test(url);
  }
  function conversationIdFromUrl7(url) {
    const m = url.match(/\/chat\/([0-9a-z-]+)/i);
    return m ? m[1] : null;
  }
  var domSelectors5 = {
    user: ".agent-chat__list__item--human:not(.agent-chat__list__item--human_placeholder)",
    assistant: ".agent-chat__list__item--ai"
  };
  async function extract7(ctx) {
    if (!ctx.domScrape)
      throw new Error("adapter-yuanbao: DOM-scrape-only adapter needs the in-page scrape hook");
    const conv = await buildConversation({
      sourcePlatform: id7,
      conversationId: conversationIdFromUrl7(ctx.url) ?? "unknown",
      messages: ctx.domScrape(domSelectors5)
    });
    conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
    return conv;
  }

  // packages/adapter-gemini/dist/index.js
  var dist_exports8 = {};
  __export(dist_exports8, {
    conversationIdFromUrl: () => conversationIdFromUrl8,
    domSelectors: () => domSelectors6,
    extract: () => extract8,
    id: () => id8,
    inject: () => injectArchive,
    matches: () => matches8
  });
  var id8 = "gemini";
  function matches8(url) {
    return /^https:\/\/gemini\.google\.com\//.test(url);
  }
  function conversationIdFromUrl8(url) {
    const m = url.match(/\/app\/([0-9a-z-]+)/i);
    return m ? m[1] : null;
  }
  var domSelectors6 = {
    user: "user-query .query-text-line, .query-text-line",
    assistant: '.model-response-text, [data-test-id="assistant-message"]'
  };
  async function extract8(ctx) {
    if (!ctx.domScrape)
      throw new Error("adapter-gemini: DOM-scrape-only adapter needs the in-page scrape hook");
    const raw = ctx.domScrape(domSelectors6);
    const messages = raw.filter((m, i) => i === 0 || m.content !== raw[i - 1].content || m.role !== raw[i - 1].role);
    const conv = await buildConversation({
      sourcePlatform: id8,
      conversationId: conversationIdFromUrl8(ctx.url) ?? "unknown",
      messages
    });
    conv.manifest.exportedAt = (/* @__PURE__ */ new Date()).toISOString();
    return conv;
  }

  // tools/harness/entry.ts
  var adapters = [dist_exports, dist_exports2, dist_exports3, dist_exports4, dist_exports5, dist_exports6, dist_exports7, dist_exports8];
  function domScrape(selectors) {
    const nodes = Array.from(document.querySelectorAll(`${selectors.user}, ${selectors.assistant}`));
    return nodes.map((el) => ({ role: el.matches(selectors.user) ? "user" : "assistant", content: (el.textContent ?? "").trim() })).filter((m) => m.content.length > 0);
  }
  function sanitize(conv) {
    return {
      ok: true,
      manifest: conv.manifest,
      messages: conv.messages.map((m) => ({
        id: m.id,
        parentId: m.parentId,
        role: m.role,
        contentLen: m.content.length,
        model: m.model ?? null,
        attachments: m.attachments,
        checksum8: m.checksumSha256.slice(0, 8)
      })),
      branches: conv.branches.map((b) => ({ forkAt: b.forkAtMessageId, count: b.messages.length }))
    };
  }
  window.__ferryTest = {
    platform: () => adapters.find((a) => a.matches(location.href))?.id ?? null,
    takeAway: async () => {
      const a = adapters.find((x) => x.matches(location.href));
      if (!a) return { ok: false, error: "unsupported site: " + location.host };
      try {
        const conv = await a.extract({ url: location.href, fetchFn: fetch.bind(window), domScrape });
        return sanitize(conv);
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    }
  };
})();
