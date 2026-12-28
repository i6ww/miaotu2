# 媒体参考图跨域问题记录

## 问题概述

在图片创作结果中选择“作为参考图”或“生成视频”时，偶尔出现 `Failed to fetch`。线上浏览器控制台提供的错误指向视频页面加载参考图，浏览器从网站媒体接口跟随重定向到 Cloudflare R2 自定义域名后，因 CDN 响应缺少允许网站来源的 CORS 响应头而拒绝脚本读取图片。

涉及地址示例：

```text
https://www.miaotu.one/api/media/{generationId}
  -> 302
https://cdn.miaotu.one/sanhub/{imageFile}
```

图片可通过 `<img>` 显示，并不代表 JavaScript 可以用 `fetch()` 读取其二进制内容。视频页面将参考图读取为 `Blob`，因此需要 CDN 对该跨域 GET 请求返回正确的 CORS 响应头。

## 线上证据

浏览器报错显示 `/api/media/{generationId}` 重定向至 `cdn.miaotu.one`，随后被 CORS 策略拦截。用户在 R2 Bucket `miaotu` 的设置中配置了 CORS，来源为 `https://www.miaotu.one`，允许方法为 `GET`、`HEAD`。

随后在生产服务器分别验证 HEAD 和 GET。GET 响应为 HTTP 200，并包含：

```http
access-control-allow-origin: https://www.miaotu.one
access-control-expose-headers: ETag,Content-Length
vary: Origin
cf-cache-status: MISS
```

因此，该图片的 R2 CORS 规则已对实际 GET 请求生效。`cf-cache-status: MISS` 表示该次响应未从 Cloudflare 缓存命中，不表示 CORS 失败。

## 方案 A：应用提供同源参考图代理

为需要读取图片字节的场景提供同源媒体代理，例如：

```text
/api/media/{generationId}?mode=reference
```

代理在服务端验证登录、生成记录归属、图片 MIME 类型和大小限制，再以原始二进制响应返回图片。浏览器继续请求 `www.miaotu.one`，不再直接读取 CDN 响应。

建议只在参考图读取路径启用代理。普通预览继续走 CDN，视频和音频媒体继续使用现有策略。返回内容使用 `image/png`、`image/jpeg` 或 `image/webp` 等 `Content-Type` 和原始二进制，不使用 Base64。

优点：

- 不依赖 CDN CORS 配置是否完整或缓存是否及时刷新。
- 可以在应用侧统一实施登录、所有权和资源大小检查。
- 可以覆盖视频页以及读取上游图片字节的工作流路径。

代价与风险：

- 每次读取图片会增加应用服务器的入站和出站流量及处理开销。
- 图片较大或并发较高时会增加服务器带宽和资源压力。
- 需要正确处理远端超时、大小限制、MIME 校验和失败响应。

## 方案 B：配置 Cloudflare R2 CORS

在存储图片的 R2 Bucket 设置 CORS 策略，限制来源为本站，并允许读取对象所需的方法。当前已配置并验证：

```text
Allowed origin: https://www.miaotu.one
Allowed methods: GET, HEAD
```

如本站确实通过 `https://miaotu.one`（无 `www`）访问，也应将该来源单独加入。避免使用通配来源。配置更新后，如对象经过 Cloudflare 缓存，应清理相关自定义域名缓存或等待缓存更新，再通过带 `Origin` 的 GET 请求验证。

优点：

- 浏览器仍可直接从 CDN 读取图片，不增加应用服务器的图片转发流量。
- 修改范围小，适用于预览以外的图片读取和上传前处理场景。
- 当前实测图片 GET 已返回正确的 `Access-Control-Allow-Origin`。

代价与风险：

- 需确保所有实际使用的站点来源和 HTTP 方法都包含在规则内。
- 缓存或其他 CDN 层可能暂时保留旧响应，需用真实 GET 和响应头确认。
- 该策略只解决浏览器跨域读取限制，不解决 CDN 对象不可用、网络超时或服务端取图失败。

## 方案比较与当前决定

| 维度 | 方案 A：同源代理 | 方案 B：R2 CORS |
| --- | --- | --- |
| 应用服务器流量 | 增加 | 不增加 |
| 参考图读取路径 | 网站域名代理二进制 | 浏览器直接读取 CDN |
| 对 CDN 配置的依赖 | 低 | 有 |
| 当前状态 | 尚未实现 | 已配置，GET 验证通过 |

当前采用方案 B，不改应用代码。先由用户在线上复测“作为参考图”和“生成视频”。如果浏览器仍报告 CORS，应检查失败请求的最终 URL、请求 `Origin`、GET 响应头和状态码，再决定是否启用方案 A 作为兜底。

## 影响范围与待验证事项

- 已确认的浏览器 CORS 报错发生在视频页面导入图片参考图时。
- 工作流中将上游 CDN 图片读取为 `Blob` 的路径也可能受到同类 CORS 影响，应在实际复测中覆盖。
- 图片创作页提交参考图时，代码路径主要由服务端读取图片 URL。现有证据不能证明该入口偶发 `Failed to fetch` 也是浏览器 CORS 导致，若仍复现，应另查应用和服务端的 CDN 请求失败日志。
- CORS 配置验证使用了图片 GET 请求，返回 HTTP 200 和匹配的允许来源头。仍需确认真实浏览器页面的两个操作均可成功。

## 复测步骤

1. 刷新线上页面，重新打开目标生成图片。
2. 选择“作为参考图”，确认图片进入参考图区域。
3. 选择“生成视频”，确认参考图导入完成并能提交。
4. 在工作流中连接已生成图片到视频节点并读取该图片作为参考素材。
5. 如失败，记录浏览器控制台完整错误及 Network 中失败请求的最终 URL、状态码、`Origin` 和响应头。

服务器侧可用下列命令检查 GET 响应。将对象地址替换成实际图片地址：

```bash
curl -sS -D - -o /dev/null \
  -H 'Origin: https://www.miaotu.one' \
  'https://cdn.miaotu.one/sanhub/example.png'
```

预期响应包含：

```http
HTTP/2 200
access-control-allow-origin: https://www.miaotu.one
```

