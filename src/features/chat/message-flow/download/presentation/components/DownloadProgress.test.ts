/**
 * @fileoverview DownloadProgress.test.ts
 * @description chat/message-flow/download｜下载完成后的「打开文件 / 打开文件夹」交互契约。
 */

import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { zh_cn } from "@/app/i18n/messages/zh_cn";
import type { DownloadTask } from "@/shared/file-transfer";
import DownloadProgress from "./DownloadProgress.vue";

const i18n = createI18n({ legacy: false, locale: "zh_cn", messages: { zh_cn } });

/** 构造下载任务。 */
function makeTask(overrides: Partial<DownloadTask> = {}): DownloadTask {
  return {
    id: "dl_1",
    filename: "demo-checklist-v1",
    status: "completed",
    progress: 100,
    downloaded: 1024,
    total: 1024,
    fileId: "dl_1",
    filePath: "C:\\temp_files\\downloads\\dl_1.bin",
    ...overrides,
  };
}

/** 以指定任务挂载下载进度卡片。 */
function mountProgress(task: DownloadTask) {
  return mount(DownloadProgress, { props: { task }, global: { plugins: [i18n] } });
}

describe("DownloadProgress", () => {
  it("下载完成后提供打开文件与打开文件夹入口", () => {
    const wrapper = mountProgress(makeTask());

    expect(wrapper.find('[data-testid="download-open-file"]').text()).toBe(zh_cn.open_file);
    expect(wrapper.find('[data-testid="download-open-folder"]').text()).toBe(zh_cn.open_folder);
    wrapper.unmount();
  });

  it("点击打开文件 / 打开文件夹分别抛出带 taskId 的事件", async () => {
    const wrapper = mountProgress(makeTask());

    await wrapper.find('[data-testid="download-open-file"]').trigger("click");
    await wrapper.find('[data-testid="download-open-folder"]').trigger("click");

    expect(wrapper.emitted("openFile")).toEqual([["dl_1"]]);
    expect(wrapper.emitted("openFolder")).toEqual([["dl_1"]]);
    wrapper.unmount();
  });

  it("失败态不提供打开入口，仅保留关闭", () => {
    const wrapper = mountProgress(makeTask({ status: "error", error: "boom" }));

    expect(wrapper.find('[data-testid="download-open-file"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="download-open-folder"]').exists()).toBe(false);
    expect(wrapper.find(".cp-downloadProgress__actions").text()).toContain(zh_cn.close);
    wrapper.unmount();
  });

  it("下载中不展示操作按钮", () => {
    const wrapper = mountProgress(makeTask({ status: "downloading", progress: 30 }));

    expect(wrapper.find(".cp-downloadProgress__actions").exists()).toBe(false);
    wrapper.unmount();
  });
});
