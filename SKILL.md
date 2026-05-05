---
name: vision-bridge
description: "分析图片内容（场景、文字、物体、图表等）。通过视觉模型桥接，让不支持图片的主模型也能理解图像。支持网址和本地文件。"
tags: [vision, image, ocr, multimodal, analysis]
metadata:
  openclaw:
    requires:
      bins: [node]
      env: [QWEN_API_KEY, VISION_PROVIDER]
---

# Vision Bridge — 图像视觉分析

当用户分享图片时，使用专门的视觉模型分析图片内容，将结果转化为文字供主模型理解。

## 支持的视觉模型

| 提供商 | 环境变量 | 默认模型 | 获取 |
|--------|---------|---------|------|
| **Qwen-VL**（默认） | `QWEN_API_KEY` | qwen-vl-max | [阿里云百炼](https://bailian.console.aliyun.com/) |
| Google Gemini | `GEMINI_API_KEY` | gemini-2.0-flash | [AI Studio](https://aistudio.google.com/apikey) |
| OpenAI 兼容 | `OPENAI_API_KEY` | gpt-4o | 各自平台 |

## 环境配置

```bash
# 方式一：阿里通义千问 VL（国内推荐，免费额度充足）
export QWEN_API_KEY="sk-xxxxxxxx"  # 从 https://bailian.console.aliyun.com/ 获取

# 方式二：Google Gemini
export GEMINI_API_KEY="xxx"

# 方式三：OpenAI 兼容 API
export OPENAI_API_KEY="sk-xxx"
export OPENAI_BASE_URL="https://api.openai.com/v1"  # 可选，兼容第三方 API

# 切换提供商（默认 qwen）
export VISION_PROVIDER="qwen"    # qwen | gemini | openai

# 指定模型（可选）
export VISION_MODEL="qwen-vl-max"
```

## 使用方法

```bash
# 分析网络图片
node scripts/vision-bridge.js "https://example.com/photo.jpg"

# 分析本地图片
node scripts/vision-bridge.js "/path/to/image.png"

# 自定义提示词
node scripts/vision-bridge.js "chart.png" --prompt "详细描述这张图表的数据趋势"
```

## Agent 工作流程

用户分享图片后：

1. **获取图片** — 如果是 URL 则下载到临时目录
2. **运行分析脚本** — `node scripts/vision-bridge.js <图片路径>`
3. **整合结果** — 将分析结果用于回答用户

脚本返回结构化的 JSON，包含：场景描述、可见文字、物体布局、数据图表信息。
