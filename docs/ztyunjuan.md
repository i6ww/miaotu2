# ztyunjuan 图片渠道调用

后台图片渠道显示名为 `ztyunjuan`，内部类型为 `apexerapi`。本文按 [图片生成器](../lib/image-generator.ts) 的 `generateWithZtyunjuanGeminiNative` 整理，脚本直连上游，跳过 SanHub 的鉴权、计费、密钥轮换和图片托管。上游仍可能计费。

## 快速开始

在仓库根目录用 Python 3.10+ 即可，无第三方依赖。[脚本](../scripts/ztyunjuan.py) 默认使用 Banana 2。先离线查看路径和 JSON，参考图内容会替换为占位符。

```powershell
python scripts/ztyunjuan.py "A lighthouse at dusk" --ratio 16:9 --size 2K --dry-run
```

真实调用时，将示例地址换成渠道配置中的 HTTPS Base URL，保留网关路径前缀，末尾不要添加版本号。输入单个上游密钥。以下三条生成命令可按需任选一条。

```powershell
$env:ZTYUNJUAN_BASE_URL = "https://gateway.example.com"
$env:ZTYUNJUAN_API_KEY = (Get-Credential -UserName api -Message "Enter API key as password").GetNetworkCredential().Password

python scripts/ztyunjuan.py "A lighthouse at dusk" --output lighthouse.img
python scripts/ztyunjuan.py "Change the sky to sunset" --model gpt-image-2 --image photo.jpg --output sunset.img
python scripts/ztyunjuan.py "Apply the second image style to the first" --model banana-pro --image photo.jpg --image style.png --ratio 4:3 --size 2K --output styled.img
```

## 模型与协议

| 后台预设 | 脚本参数 | URL 中的模型 ID |
| --- | --- | --- |
| Banana 2 | `banana-2` 或 `gemini_3.1_flash_image_preview` | `gemini-3.1-flash-image-preview` |
| Banana Pro | `banana-pro` 或 `gemini_3.0_pro_image_preview` | `gemini-3-pro-image-preview` |
| GPT Image 2 | `gpt-image-2` | `gpt-image-2` |

其他模型请直接传上游 ID。三个图片预设均使用下列协议。另一个入口 [Sora 适配器](../lib/sora-api.ts) 也接受该渠道类型，其图片生成走 `/v1/images/generations`，视频创建走 `/v1/videos`。脚本仅覆盖图片渠道的 generateContent 路径。

```http
POST /v1beta/models/gemini-3-pro-image-preview:generateContent HTTP/1.1
Authorization: Bearer <API_KEY>
Content-Type: application/json

{
  "contents": [{
    "role": "user",
    "parts": [
      {"text": "Change the sky to sunset"},
      {"inlineData": {"mimeType": "image/jpeg", "data": "<BASE64>"}}
    ]
  }],
  "generationConfig": {
    "responseModalities": ["TEXT", "IMAGE"],
    "imageConfig": {"aspectRatio": "4:3", "imageSize": "2K"}
  }
}
```

- 提示词必填。文生图只保留 text 项。参考图按输入顺序追加，每张使用独立的 inlineData，填纯 Base64，去掉 Data URL 前缀。
- 脚本仅发送显式指定的比例和分辨率（1K、2K、4K），两者均省略时跳过 imageConfig。项目还可从目标尺寸推断分辨率。此路径不转发 quality。可用档位取决于上游模型。
- 可选的 `--idempotency-key` 同时设置 `Idempotency-Key` 和 `X-Idempotency-Key`。同一请求重试时复用该值。脚本单次提交，网络超时设为 300 秒，超时后先核对上游记录，避免重复计费。

## 返回与排错

脚本优先打印图片链接，不自动下载。若只有内联图片，则从 `candidates[].content.parts[].inlineData.data`、`inline_data`、图片 Data URL 或 `b64_json` 解码第一张，按原始格式保存到 `--output`（默认 `result.img`）。扩展名不会触发转码。输出路径已存在时会在提交前退出。

遇到 401 或 403 检查渠道密钥和模型权限，404 检查路径前缀与模型 ID，400 可先省略比例、分辨率和参考图再逐项排查。HTTP 成功但缺少图片时，检查上游记录中的 finishReason 和文本内容。不要在日志中公开密钥、签名链接或参考图。
