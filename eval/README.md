# AI Prompt评估平台

## 运行方式

### 1. 启动后端服务器（必须先启动）

```bash
cd eval/server
python -m pip install -r requirements.txt
python run.py
```

**重要提示**：
- `.env` 文件已配置好，包含你的 API token
- 后端默认运行在 `http://localhost:8000`
- 看到 "Uvicorn running on http://127.0.0.1:8000" 表示启动成功
- **必须保持后端运行**，前端才能正常工作

### 2. 访问前端界面

在浏览器中打开：`http://localhost:8000`

**故障排查**：
- 如果看到"无法连接到后端服务器"，检查后端是否正在运行
- 如果看到"AI_BUILDER_TOKEN 未设置"，检查 `eval/server/.env` 文件是否存在

## 目录说明
- `web/`：前端静态页面（HTML/CSS/JS）
- `server/`：FastAPI 后端
- `mock/`：虚拟数据与API请求样例
- `TEST_PLAN.md`：功能测试计划

## 数据同步说明
默认从 `eval/mock/sync/metadata.json` 读取录音数据。
如需切换真实导出目录，设置环境变量：
`MOMENT_SYNC_DIR=/path/to/export`

## AI配置
需要设置 `AI_BUILDER_TOKEN` 才能获得真实AI回复。
可选设置 `AI_BUILDER_MODEL`（默认 `grok-4-fast`）。
