# AI Prompt评估平台测试计划

## 目标
- 验证对话实验与Prompt管理两大流程可用
- 覆盖录音数据刷新、对话生成、反馈提交、Prompt版本管理
- 确认前后端接口协作一致，关键交互不阻塞
- 覆盖Prompt新版本创建、重测生成新对话、历史对话切换

## 测试前准备
- 启动后端：`cd eval/server && python -m pip install -r requirements.txt && python run.py`
- 确认访问 `http://localhost:8000`
- 确认 `eval/mock/sync/metadata.json` 存在（模拟同步数据）

## 关键功能测试
### 1. 录音数据加载与刷新
- 操作：进入「对话实验」页，观察左侧录音列表是否展示
- 预期：显示5条录音，时间、时长与转录文本存在
- 操作：点击「刷新数据」
- 预期：接口 `/api/recordings/refresh` 返回列表，前端刷新无报错

### 2. 开始对话与AI问题生成
- 操作：选择至少1条录音，点击「开始新对话」
- 预期：出现AI消息，包含录音引用和3个问题
- 操作：连续发送用户回复
- 预期：用户消息右侧显示，AI follow-up 正常返回
- 操作：配置 `AI_BUILDER_TOKEN` 后重试
- 预期：AI回复不再是模板，内容与上下文一致

### 3. 对话反馈提交
- 操作：点击「结束并评价」，填写整体评分、问题评分、标签与行动计划
- 预期：点击提交后调用 `/api/sessions/{id}/feedback`，返回成功提示
- 验证：刷新Prompt详情页，历史对话评分与标签更新

### 4. Prompt版本管理
- 操作：切换到「Prompt管理」，查看卡片列表
- 预期：显示当前版本标识、使用次数、平均评分
- 操作：点击卡片进入详情，编辑Prompt文本后保存
- 预期：文本内容更新，不影响其它版本
- 操作：进入编辑模式，点击「创建新版本」
- 预期：创建新Prompt版本并返回到卡片列表

### 5. 历史对话查看与重测
- 操作：在Prompt详情页展开历史对话
- 预期：对话内容与评分可见
- 操作：点击「用当前版本重新测试」
- 预期：生成新的对话并写入新session
- 操作：对话实验页切换到「对话历史」
- 预期：历史对话列表可浏览，点击后展示对话内容（只读）

## API联调验证（使用虚拟JSON）
- 使用 `eval/mock/api_payloads.json` 中的示例请求
- 验证 `POST /api/conversations/start`、`POST /api/conversations/{id}/message`
- 验证 `POST /api/sessions/{id}/feedback`
- 验证 `POST /api/prompts` 与 `PUT /api/prompts/{id}`

## 风险点
- 未配置 `AI_BUILDER_TOKEN` 时，后端返回明确错误提示
- 浏览器缓存导致静态资源未刷新，可强制刷新
