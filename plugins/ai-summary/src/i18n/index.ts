// 插件自带文案（zh_cn / en_us），不依赖宿主词表。
import { AI_PROVIDER_PRESETS } from "../domain/aiProvider";
import { getContext } from "../host/bridge";

type Dict = Record<string, string>;

const zhCn: Dict = {
  ai_summary_panel_title: "AI 总结",
  ai_summary_open: "生成 AI 摘要",
  ai_summary_run: "生成总结",
  ai_summary_regenerate: "重新生成",
  ai_summary_close: "关闭",
  ai_summary_reading: "正在读取当前频道…",
  ai_summary_message_count: "共 {count} 条消息",
  ai_summary_loaded_count: "频道已载入 {loaded} 条",
  ai_summary_time_range: "时间范围：{range}",
  ai_summary_scope_label: "范围",
  ai_summary_scope_all: "全部（{count} 条）",
  ai_summary_scope_selection: "聊天中已选（{count} 条）",
  ai_summary_scope_selection_hint: "在聊天中右键消息 →「多选」可勾选要总结的消息",
  ai_summary_scope_selection_partial: "聊天中已选 {total} 条，其中 {usable} 条可参与总结",
  ai_summary_scope_empty: "当前范围内没有可总结的消息，请调整时间范围或重新多选消息",
  ai_summary_range_label: "时间",
  ai_summary_range_none: "不限",
  ai_summary_range_hour: "最近 1 小时",
  ai_summary_range_today: "今天",
  ai_summary_range_week: "最近 7 天",
  ai_summary_range_placeholder: "选择时间",
  ai_summary_truncated: "消息较多，仅包含最近 {count} 条",
  ai_summary_more_history: "频道还有更早的历史消息未载入",
  ai_summary_load_more: "加载更多历史",
  ai_summary_load_more_done: "已载入 {count} 条更早消息",
  ai_summary_load_more_none: "已无更早历史",
  ai_summary_load_more_failed: "加载更早消息失败，请稍后重试",
  ai_summary_result_title: "总结结果",
  ai_summary_cached: "（缓存）",
  ai_summary_empty_messages: "当前频道暂无可总结的消息",
  ai_summary_no_channel: "请先选择一个频道，再生成总结",
  ai_summary_unsupported_host: "当前客户端版本不支持读取频道消息，请升级客户端后重试",
  ai_summary_failed: "总结请求失败，请重试。",
  ai_summary_confirm_destination: "确认后，将把 {count} 条消息发送到 {destination}。",
  ai_summary_confirm_send: "确认发送",
  ai_summary_cancel_send: "取消",
  ai_summary_unavailable: "摘要服务暂不可用，请检查连接或更换摘要后端。",
  ai_summary_timeout: "等待摘要超时。服务可能已收到消息；请确认后再重试。",
  ai_summary_check_settings: "无法使用当前 AI 配置。请到「设置 → 插件设置 → AI 服务提供方」检查服务地址和凭据。",
  ai_summary_source_client: "来源：{provider} · {model}",
  ai_summary_source_server: "来源：聊天服务端 /api/ai/summarize",
  ai_summary_configure_hint:
    "当前使用服务端总结；如需改用自选模型，请到「设置 → 插件设置 → AI 摘要」配置自管 AI provider。",
  ai_summary_incomplete_config: "自管 AI 配置不完整（缺少 base URL 或模型名），请到「设置 → 插件设置 → AI 摘要」补全",
  ai_summary_api_key_missing: "已选择 {provider}，但尚未配置 API Key（设置 → 插件设置 → AI 摘要）",
  ai_summary_settings_title: "AI 摘要后端",
  ai_summary_settings_desc: "选择生成总结所走的通道；可在「设置 → 插件设置」中修改。",
  ai_summary_backend_auto: "自动",
  ai_summary_backend_client: "仅自配 AI",
  ai_summary_backend_server: "仅服务端",
  ai_summary_backend_hint_auto: "优先使用自配 AI（设置 → 插件设置 → AI 摘要）：未配置时自动回退聊天服务端。",
  ai_summary_backend_hint_client: "只使用自配 AI；未配置或调用失败时给出提示，不会偷偷回退服务端。",
  ai_summary_backend_hint_server: "只使用聊天服务端 /api/ai/summarize，忽略自配 AI。",
  ai_summary_backend_save_failed: "后端偏好保存失败，请稍后重试。",
  ai_summary_client_required_missing:
    "当前为「仅自配 AI」，但尚未配置 AI provider，请到「设置 → 插件设置 → AI 摘要」配置，或把后端改为「自动」/「仅服务端」",
  // 自管 provider 设置项（从宿主「AI 服务」设置迁移）
  ai_settings_title: "AI 服务提供方",
  ai_settings_desc: "配置本插件使用的 OpenAI 兼容 AI provider（base URL / 模型 / API Key / 采样参数）。",
  ai_settings_provider: "服务来源",
  ai_settings_base_url: "Base URL",
  ai_settings_model: "模型",
  ai_settings_model_placeholder: "先拉取模型列表，或手动填写模型名",
  ai_settings_model_pick: "从已拉取的模型中选择",
  ai_settings_model_pick_placeholder: "（不修改）",
  ai_settings_fetch_models: "拉取模型列表",
  ai_settings_fetching: "拉取中…",
  ai_settings_models_failed: "拉取模型列表失败。",
  ai_settings_models_loaded: "已拉取 {count} 个模型。",
  ai_settings_api_key: "API Key",
  ai_settings_api_key_placeholder: "sk-…（仅写入系统凭据管理器）",
  ai_settings_api_key_saved: "已配置",
  ai_settings_api_key_not_set: "未配置",
  ai_settings_save_key: "保存密钥",
  ai_settings_clear_key: "清除密钥",
  ai_settings_key_saved_toast: "API Key 已保存到系统凭据管理器。",
  ai_settings_key_cleared_toast: "API Key 已清除。",
  ai_settings_key_save_failed: "保存 API Key 失败。",
  ai_settings_key_clear_failed: "清除 API Key 失败。",
  ai_settings_enter_key: "请输入 API Key。",
  ai_settings_base_url_required: "请先填写 Base URL。",
  ai_settings_secret_hint: "API Key 仅写入系统凭据管理器，不落插件存储与日志。",
  ai_settings_secure_storage_unavailable: "系统凭据管理器不可用，无法保存 API Key。",
  ai_settings_advanced: "高级（采样参数与提示词）",
  ai_settings_temperature: "温度",
  ai_settings_timeout: "超时（毫秒）",
  ai_settings_system_prompt: "系统提示词",
  ai_settings_system_prompt_placeholder: "留空使用内置默认提示词",
  ai_settings_status_ready: "自配 AI 已就绪",
  ai_settings_status_not_ready: "自配 AI 未配置",
  ai_provider_openai_label: "OpenAI",
  ai_provider_openai_hint: "官方 OpenAI 接口；模型名可按账号可用范围调整。",
  ai_provider_deepseek_label: "DeepSeek",
  ai_provider_deepseek_hint: "DeepSeek 官方 base URL 为 https://api.deepseek.com（兼容 OpenAI）。",
  ai_provider_dashscope_label: "通义千问（阿里云百炼）",
  ai_provider_dashscope_hint: "百炼 OpenAI 兼容模式；推荐使用带业务空间 ID 的地域域名。",
  ai_provider_moonshot_label: "Kimi（Moonshot）",
  ai_provider_moonshot_hint: "点击「拉取模型列表」获取模型名，或按控制台填写。",
  ai_provider_ollama_label: "本地 Ollama",
  ai_provider_ollama_hint: "本地推理，无需 API Key；请先运行 ollama serve 并拉取对应模型。",
  ai_provider_custom_label: "自定义（OpenAI 兼容）",
  ai_provider_custom_hint: "填写任意 OpenAI 兼容网关的 base URL，例如自建代理、vLLM 或 One-API。",
};

const en: Dict = {
  ai_summary_panel_title: "AI Summary",
  ai_summary_open: "Open AI summary",
  ai_summary_run: "Summarize",
  ai_summary_regenerate: "Regenerate",
  ai_summary_close: "Close",
  ai_summary_reading: "Reading the current channel…",
  ai_summary_message_count: "{count} message(s)",
  ai_summary_loaded_count: "{loaded} message(s) loaded in the channel",
  ai_summary_time_range: "Time range: {range}",
  ai_summary_scope_label: "Scope",
  ai_summary_scope_all: "All ({count})",
  ai_summary_scope_selection: "Selected in chat ({count})",
  ai_summary_scope_selection_hint:
    "Right-click a message in the chat → “Multi-select” to pick the messages to summarize",
  ai_summary_scope_selection_partial:
    "{total} message(s) selected in chat, {usable} of them can be summarized",
  ai_summary_scope_empty: "No summarizable message in the current scope. Adjust the time range or re-select.",
  ai_summary_range_label: "Time",
  ai_summary_range_none: "Any",
  ai_summary_range_hour: "Last hour",
  ai_summary_range_today: "Today",
  ai_summary_range_week: "Last 7 days",
  ai_summary_range_placeholder: "Pick time",
  ai_summary_truncated: "Too many messages; only the latest {count} are included",
  ai_summary_more_history: "Earlier history is not loaded yet",
  ai_summary_load_more: "Load earlier messages",
  ai_summary_load_more_done: "Loaded {count} earlier message(s)",
  ai_summary_load_more_none: "No earlier history",
  ai_summary_load_more_failed: "Failed to load earlier messages. Try again later.",
  ai_summary_result_title: "Summary",
  ai_summary_cached: "(cached)",
  ai_summary_empty_messages: "No messages to summarize in this channel",
  ai_summary_no_channel: "Select a channel before summarizing",
  ai_summary_unsupported_host:
    "This client version cannot read channel messages. Please update the client.",
  ai_summary_failed: "Summary request failed. Try again.",
  ai_summary_confirm_destination: "Confirm to send {count} messages to {destination}.",
  ai_summary_confirm_send: "Confirm send",
  ai_summary_cancel_send: "Cancel",
  ai_summary_unavailable: "The summary service is unavailable. Check your connection or switch backends.",
  ai_summary_timeout: "The summary timed out. The service may have received the messages; confirm before retrying.",
  ai_summary_check_settings: "The current AI configuration cannot be used. Check the endpoint and credentials in Settings → Plugin settings → AI service provider.",
  ai_summary_source_client: "Source: {provider} · {model}",
  ai_summary_source_server: "Source: chat server /api/ai/summarize",
  ai_summary_configure_hint:
    "Using the server-side summary. To use your own model, configure the plugin AI provider in Settings → Plugin settings → AI summary.",
  ai_summary_incomplete_config:
    "The plugin AI configuration is incomplete (missing base URL or model). Finish it in Settings → Plugin settings → AI summary.",
  ai_summary_api_key_missing: "{provider} is selected but no API key is configured (Settings → Plugin settings → AI summary)",
  ai_summary_settings_title: "AI summary backend",
  ai_summary_settings_desc: "Pick the channel used to generate summaries; editable in Settings → Plugin settings.",
  ai_summary_backend_auto: "Auto",
  ai_summary_backend_client: "Own AI only",
  ai_summary_backend_server: "Server only",
  ai_summary_backend_hint_auto: "Prefer the plugin-configured AI (Settings → Plugin settings → AI summary); fall back to the chat server when it is not configured.",
  ai_summary_backend_hint_client: "Use the plugin-configured AI only; when it is not configured or fails, show a hint instead of silently falling back.",
  ai_summary_backend_hint_server: "Use the chat server /api/ai/summarize only; ignore the plugin AI configuration.",
  ai_summary_backend_save_failed: "Failed to save the backend preference. Try again later.",
  ai_summary_client_required_missing:
    "Backend is “Own AI only” but no AI provider is configured. Configure it in Settings → Plugin settings → AI summary, or switch the backend to “Auto” / “Server only”.",
  // Plugin-managed provider settings (migrated from the host Settings → AI service tab)
  ai_settings_title: "AI service provider",
  ai_settings_desc: "Configure the OpenAI-compatible AI provider used by this plugin (base URL / model / API key / sampling).",
  ai_settings_provider: "Provider",
  ai_settings_base_url: "Base URL",
  ai_settings_model: "Model",
  ai_settings_model_placeholder: "Fetch the model list first, or type a model name",
  ai_settings_model_pick: "Pick from fetched models",
  ai_settings_model_pick_placeholder: "(leave unchanged)",
  ai_settings_fetch_models: "Fetch models",
  ai_settings_fetching: "Fetching…",
  ai_settings_models_failed: "Failed to fetch the model list.",
  ai_settings_models_loaded: "Fetched {count} model(s).",
  ai_settings_api_key: "API Key",
  ai_settings_api_key_placeholder: "sk-… (stored in the OS credential store only)",
  ai_settings_api_key_saved: "configured",
  ai_settings_api_key_not_set: "not configured",
  ai_settings_save_key: "Save key",
  ai_settings_clear_key: "Clear key",
  ai_settings_key_saved_toast: "API key saved to the OS credential store.",
  ai_settings_key_cleared_toast: "API key cleared.",
  ai_settings_key_save_failed: "Failed to save the API key.",
  ai_settings_key_clear_failed: "Failed to clear the API key.",
  ai_settings_enter_key: "Enter an API key first.",
  ai_settings_base_url_required: "Fill in the base URL first.",
  ai_settings_secret_hint: "The API key goes to the OS credential store only, never to plugin storage or logs.",
  ai_settings_secure_storage_unavailable:
    "The OS credential store is unavailable, so the API key cannot be saved.",
  ai_settings_advanced: "Advanced (sampling and prompt)",
  ai_settings_temperature: "Temperature",
  ai_settings_timeout: "Timeout (ms)",
  ai_settings_system_prompt: "System prompt",
  ai_settings_system_prompt_placeholder: "Leave empty to use the built-in default prompt",
  ai_settings_status_ready: "Own AI ready",
  ai_settings_status_not_ready: "Own AI not configured",
  ai_provider_openai_label: "OpenAI",
  ai_provider_openai_hint: "Official OpenAI endpoint. Choose a model available on your account.",
  ai_provider_deepseek_label: "DeepSeek",
  ai_provider_deepseek_hint: "DeepSeek's official base URL is https://api.deepseek.com (OpenAI compatible).",
  ai_provider_dashscope_label: "Qwen (Alibaba Cloud Model Studio)",
  ai_provider_dashscope_hint: "Model Studio's OpenAI-compatible mode. Use the regional endpoint for your workspace.",
  ai_provider_moonshot_label: "Kimi (Moonshot)",
  ai_provider_moonshot_hint: "Select Fetch models to find a model, or enter the name shown in your console.",
  ai_provider_ollama_label: "Local Ollama",
  ai_provider_ollama_hint: "No API key is needed for local inference. Run ollama serve and pull the model first.",
  ai_provider_custom_label: "Custom (OpenAI compatible)",
  ai_provider_custom_hint: "Enter the base URL of an OpenAI-compatible gateway such as your own proxy, vLLM, or One-API.",
};

const messages = { zh_cn: zhCn, en_us: en };

export function dateLocale(): "zh-CN" | "en-US" {
  return resolveLocale(currentLanguage()) === "en_us" ? "en-US" : "zh-CN";
}

function resolveLocale(lang?: string): keyof typeof messages {
  return /^en(?:[-_]|$)/i.test(lang?.trim() ?? "") ? "en_us" : "zh_cn";
}

function currentLanguage(): string | undefined {
  try {
    return getContext().server.lang;
  } catch {
    // 插件上下文尚未绑定时使用默认语言。
    return undefined;
  }
}

/** 按指定语言查找插件文案，并支持具名插值。 */
export function translate(lang: string | undefined, key: string, params?: Record<string, string | number>): string {
  let str = messages[resolveLocale(lang)][key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, "g"), () => String(v));
    }
  }
  return str;
}

export function t(key: string, params?: Record<string, string | number>): string {
  return translate(currentLanguage(), key, params);
}

/** 兼容摘要缓存中保存的预设名称，也接受预设 ID。 */
export function providerLabel(value: string): string {
  const preset = AI_PROVIDER_PRESETS.find(({ id, label }) => id === value || label === value);
  return preset ? t(`ai_provider_${preset.id}_label`) : value;
}
