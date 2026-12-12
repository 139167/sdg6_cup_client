# AquaPulse 水脉杯

[English](README.md) | **简体中文**

**一只按 GB 3838-2002 给地表水判级的蓝牙智能水杯**
四路低成本传感器 → ESP32 BLE → Nuxt 3 客户端/BFF → 随机森林 Pipeline → 分析大屏

[![Nuxt 3](https://img.shields.io/badge/Nuxt-3.17.7-00DC82?logo=nuxt&logoColor=white)](https://nuxt.com/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![scikit-learn](https://img.shields.io/badge/scikit--learn-RandomForest-F7931E?logo=scikitlearn&logoColor=white)](https://scikit-learn.org/)
[![ESP32-S3 BLE](https://img.shields.io/badge/ESP32--S3-BLE-000000?logo=espressif&logoColor=white)](#11-硬件部署与安全)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> **项目**：北京大学"A 计划" SDG-6（清洁饮水）赛道，双人黑客松项目
>
> **作者**：宓孝同（Xiaotong Mi，MMiter）、李昊哲（Haozhe Li，FQO3）
>
> **硬件 / 技术栈**：ESP32-S3 BLE 桥接 + Arduino Pro Mini 采集板 / Nuxt 3.17.7 + Nitro / FastAPI + scikit-learn / SQLite + 高德地图 / FastAPI LLM 与 LSTM 服务
>
> **设计文档**：[API_DESIGN.md](API_DESIGN.md) · [ANALYTICS_DESIGN.md](ANALYTICS_DESIGN.md) · [项目总架构设计.md](项目总架构设计.md)

本仓库是团队仓库的清洗后公开快照，包含水杯固件（Pro Mini 采集 + ESP32-S3 BLE 桥接）、带薄 BFF 的 Nuxt 3 客户端、按四参数判级的 FastAPI 随机森林服务、带 SQLite / 高德地图 / K-means 的 Nuxt 3 分析平台，以及 LLM 提案与 LSTM 趋势两个 FastAPI 服务。清洗后的训练集和训练好的模型都在仓库里，因此没有硬件也能跑通 Pipeline 和大屏；客户端同样提供 Demo 模式。

---

## 目录

- [1. 背景与目标](#1-背景与目标)
- [2. 架构总览](#2-架构总览)
- [3. 关键结果与交付内容](#3-关键结果与交付内容)
- [4. 仓库结构](#4-仓库结构)
- [5. 代码结构](#5-代码结构)
- [6. 接口与配置](#6-接口与配置)
- [7. 快速开始](#7-快速开始)
- [8. 复现与使用](#8-复现与使用)
- [9. 代码与文档对应关系](#9-代码与文档对应关系)
- [10. 数据与模型来源](#10-数据与模型来源)
- [11. 硬件、部署与安全](#11-硬件部署与安全)
- [12. 局限与后续工作](#12-局限与后续工作)
- [13. 引用、许可与致谢](#13-引用许可与致谢)

---

## 1. 背景与目标

SDG-6 要求人人享有清洁饮水与卫生设施，但日常水质检测仍被实验室绑定：采样、运输、上机，一套流程的成本远高于普通家庭愿意为"看一眼水质"付出的价格。四颗廉价传感器做成的水杯不可能替代实验室，但可以充当筛查工具——告诉用户这杯水是否值得送检，并把大量单点筛查汇成一张公共地图。

这个黑客松版本要回答四个问题：

1. 水温、pH、电导率（EC）、浊度这四个低成本参数，能否支撑一个有参考价值的 GB 3838-2002 筛查等级？
2. 整条链路能否只在浏览器里跑通：BLE 进、等级出，本地不加载模型？
3. 高频实时显示能否与数据采集解耦，只把用户确认过的稳定样本入库？
4. 单点读数能否变成区域大屏、LLM 提案和 LSTM 趋势分析？

这个仓库同时是双人分工的物证。下面的归属来自 git 历史，而不是旧 README 里的表：

| 成员 | git 身份 | `main` 提交数 | 触碰的路径 | 负责模块 |
|---|---|---:|---|---|
| 宓孝同 Xiaotong Mi | `MMiter`（清理提交署名为 `Xiaotong Mi`） | 41 + 1 = 42 | `WaterQuality/**`（数据、Pipeline、SHAP）、`Services/LLM/**`、`Services/LSTM/**`、`part3-analytics-platform/src/services/kmeansCluster.js`、`part3-analytics-platform/pages/index.vue`、大部分文档 | 数据采集、随机森林 Pipeline、SHAP、LLM 服务、LSTM 服务、K-means、文档 |
| 李昊哲 Haozhe Li | `FQO3` | 53 | `firmware/**`、`client/**`、`part3-analytics-platform/**`（种子、地图、构建）、`API_DESIGN.md` | 固件、Nuxt 客户端与 BFF、分析大屏、种子数据 |

2026-12-12 用 `git shortlog -sn main` 统计：**`main` 共 95 次提交——FQO3 53、MMiter 41、Xiaotong Mi 1**；`origin/main` 为 94 次（FQO3 53、MMiter 41）。多出的 1 次是公开发布清理提交，署名 `Xiaotong Mi`，邮箱与 `MMiter` 相同。旧 README 写的"94 commits"描述的是 `origin/main`，不是当前本地 `main`。模块归属来自 `git log --format='%an' --name-only main`。

## 2. 架构总览

```mermaid
flowchart LR
    subgraph CUP["水杯端"]
        PM["Arduino Pro Mini<br/>pH / EC / 浊度 / 水位"]
        ESP["ESP32-S3<br/>UART1 转 BLE 桥接"]
        PM -- "JSON 行，115200" --> ESP
    end
    subgraph EDGE["边缘端"]
        CL["Nuxt 3 客户端 :3000<br/>Web Bluetooth / Web Serial"]
        BFF["Nuxt BFF<br/>server/api"]
        CL --> BFF
    end
    subgraph MODEL["模型层"]
        RF["FastAPI Pipeline :8080<br/>随机森林，4 特征"]
    end
    subgraph BACK["分析端"]
        API["分析后端 :4000<br/>Nuxt Nitro + SQLite"]
        DASH["大屏<br/>高德地图 + K-means"]
        LLM["LLM 服务 :8090"]
        LSTM["LSTM 服务 :8091"]
    end
    ESP -- "0xFFE1 Notify" --> CL
    BFF -- "链路 A：POST /predict" --> RF
    BFF -- "链路 B：POST /predict" --> RF
    RF -- "grade / confidence" --> BFF
    BFF -- "链路 B：POST /reports + X-API-Key" --> API
    API --> DASH
    API --> LLM
    API --> LSTM
```

| 层 | 实现 | 职责 |
|---|---|---|
| 水杯端 | `firmware/cup_promini/`、`firmware/cup_ble/` | 读三路模拟传感器和水位探针，换算工程单位，每 700 ms 发一行 JSON，经 BLE 转发 |
| 边缘客户端 | `client/`（Nuxt 3.17.7） | Web Bluetooth/Serial 输入、三帧中位数、实时 GB 等级、20 条样本采集、历史记录 |
| BFF | `client/server/api/` | 隐藏后端地址与 API Key，代理 `/api/evaluate`、`/api/reports`、`/api/geocode` |
| 判级服务 | `WaterQuality/Water Quality Pipeline/app.py` | 加载 joblib 模型，返回等级、等级序号、置信度与各类概率 |
| 分析后端 | `part3-analytics-platform/`（Nuxt Nitro + SQLite） | 报告入库、20 条样本与真实性校验、按区域聚合、为大屏供数 |
| 分析服务 | `Services/LLM/`、`Services/LSTM/` | 区域/点位/聚类快照生成 Markdown 提案；异常、下一步趋势与滚动 LSTM 重训 |
| 大屏 | `part3-analytics-platform/pages/index.vue` | 高德地图、KPI 卡、报告流、K-means 图层、LLM/LSTM 操作入口 |

### 2.1 两条独立调用链

客户端刻意把"显示等级"和"留下记录"拆开。只有链路 B 会写库。

| | 链路 A：实时判级 | 链路 B：提交报告 |
|---|---|---|
| 触发 | 前三帧之后，每两个新的 BLE/串口/Demo 帧 | 采集状态机完成后，用户点"提交报告" |
| 频率 | 高（每两帧一次 3 帧聚合，约 1.4 s） | 低（每次用户操作一次） |
| 是否入库 | 否 | 是，写入 `reports` 表 |
| 数据路径 | 客户端 → `POST /api/evaluate` → BFF → Pipeline `POST /predict` | 客户端（采集期间 20 次 `POST /api/evaluate`）→ `POST /api/reports` → BFF → Pipeline `POST /predict` → 分析后端 `POST /api/v1/reports` |
| 返回 | `{grade, grade_index, confidence, probabilities}` | 分析后端返回 `{report_id, grade, grade_index, ...}` |
| 用途 | 覆盖实时 GB 显示，并向本地判级时间线追加一个点 | 历史列表、地图点位、大屏 KPI、LLM/LSTM 输入 |

BFF 是代理，不是第二个判级器：`evaluate.post.ts` 只把 `body.metrics` 转给 Pipeline，再把 Pipeline 的裸对象包成 `{code, message, data}`；`reports.post.ts` 先取等级，再带 `X-API-Key` 转发给分析后端。API Key 和真实后端地址都不会下发浏览器。运行代码里**没有 MQTT、WebSocket 或消息队列**；BLE GATT Notify 是水杯端唯一的传输方式，大屏按需刷新，并轮询 LSTM 任务状态。

## 3. 关键结果与交付内容

| 事实 | 核实值 | 位置 |
|---|---|---|
| 传感器帧率 | 每帧 700 ms（`SAMPLE_INTERVAL_MS = 700`） | `firmware/cup_promini/cup_promini.ino`、`firmware/cup_ble_bw16/cup_ble_bw16.ino` |
| 客户端聚合 | 逐字段取 3 帧中位数；`wet` 取最新帧 | `client/composables/useBle.ts`、`useSerial.ts`、`useWqi.ts` |
| 采集 | 20 条有效样本、5 帧稳定窗口、CV 阈值、2σ 离散过滤、60 次上限 | `client/composables/useCapture.ts` |
| 判级模型 | 随机森林 400 棵树、`class_weight='balanced'`、4 特征 | `WaterQuality/Water Quality Pipeline/train.save.py` |
| 文档记录的模型指标 | Acc 74.1%、QWK 0.869、MAE 0.316、Fano 天花板 78.8% | `WaterQuality/Water Quality Pipeline/README.md`、`WaterQuality/Water Quality Pipeline/Data Report/Analysis For Four Factors.txt` |
| 数据集 | 清洗后 26,008 个数据行 / 26,007 条非空记录 | `WaterQuality/Data/Merge.csv` |
| 大屏种子 | 北京 12 区 × 18 点 = 216 条种子报告，每条 20 个原始样本 | `part3-analytics-platform/src/seed.js` |
| 提交数 | `main` 95（53 / 41 / 1），`origin/main` 94 | `git shortlog -sn main` |

读者实际可以做的事：

- 没有硬件也能跑通整条判级链路：Demo 模式每 700 ms 生成同结构的 `Metrics` 帧，走同一个 BFF 和 Pipeline。
- 有硬件时用 Pro Mini + ESP32-S3，或直接用 ESP32 直采固件，在浏览器里看 GB 等级变化。
- 提交一份带位置、水体类型和真实性确认的 20 条样本报告，在高德地图上看到它成为实时点。
- 对报告做地理/水质 K-means，渲染凸包聚类。
- 让 LLM 服务生成区域、点位或聚类提案；让 LSTM 服务做异常判断、下一步趋势或区域分析。

仓库没有做实地精度、检测量程、延迟或续航测试。上面的模型指标是文档记录的留出集数字（Fano 是理论上限），不是为这份 README 重新测的；§10 记录了更早的评估产物及其矛盾。

## 4. 仓库结构

```
sdg6_cup_client/
├── README.md / README.zh-CN.md     英文 / 中文
├── LICENSE                         MIT，两位作者
├── .gitignore                      排除 config/amap.json、.env、各类缓存
├── config/amap.example.json         高德 Key 模板；复制为 config/amap.json（已 gitignore）
├── API_DESIGN.md                   BLE GATT + REST 契约
├── ANALYTICS_DESIGN.md             大屏与 LLM 设计（设计阶段文档）
├── 项目总架构设计.md                三端架构说明
├── client/                         Nuxt 3.17.7 客户端 + BFF，端口 3000
│   ├── components/                 MetricCard.vue
│   ├── composables/                useBle / useSerial / useWqi / useEvaluate / useCapture / useReports / useRatingHistory
│   ├── pages/                      index.vue（主页面）、history.vue（跳转）、index排版参考.vue（排版草稿）
│   ├── server/api/                 5 条 BFF 路由：evaluate、reports、reports/[id]、geocode
│   ├── types/                      reading.ts（GB 等级、载荷、采集聚合类型）
│   ├── nuxt.config.ts              runtimeConfig、0.0.0.0:3000、Nitro node-server
│   ├── package.json / package-lock.json / pnpm-lock.yaml
│   ├── .env.example                后端、Pipeline、Demo 开关（高德 Key 见 config/）
│   └── ecosystem.config.cjs        pm2 开发入口
├── part3-analytics-platform/       Nuxt 3.15.1 + Nitro 分析平台，端口 4000
│   ├── pages/                      index.vue（高德大屏）
│   ├── server/api/v1/              18 条 REST 路由
│   ├── server/utils/               响应封套、mapper、快照
│   ├── src/                        db/config/seed + K-means、高德、LLM、LSTM client
│   ├── scripts/                    reset-db、clear-data、check 等脚本
│   ├── data/                       运行时 SQLite（当前只有被忽略的 WAL/SHM）
│   ├── nuxt.config.ts / package.json / .env.example
│   ├── ORCHESTRATION_API.md        LLM/LSTM 编排契约
│   ├── P3_API_DESIGN.md            大屏/报告/地图 API 设计
│   └── PART3_PROJECT_EXPLANATION.md
├── Services/
│   ├── LLM/                        FastAPI :8090，提案生成 + SQLite 缓存
│   └── LSTM/                       FastAPI :8091，异常/趋势 + 滚动重训
├── WaterQuality/                   磁盘约 81 MB（见下方警告）
│   ├── RawData/                    25 个小时级监测总站 CSV（35,010 条）+ 爬虫/清洗脚本
│   ├── Data/                       25 个清洗 CSV、Merge.csv、数据集excel版.xlsx
│   ├── Water Quality Pipeline/     随机森林训练/评估/API、70 MB 模型、报告、4 特征 SHAP 图
│   ├── SHAP Analysis/              4 特征与 9 特征 SHAP 脚本；10 张九特征图
│   └── TOPSIS-Rejected/            被放弃的 TOPSIS 原型
└── firmware/
    ├── cup_ble/                    ESP32-S3 BLE 桥接（UART1 → 0xFFE1）
    ├── cup_ble_bw16/               ESP32 直采固件（目录名是历史遗留）
    ├── cup_promini/                Pro Mini 采集，输出 JSON 行
    └── 参考程序/                    pH / TDS / 浊度厂商参考程序
```

> **数据体积警告。** `WaterQuality/` 在磁盘上为 **81 MB**。原始与清洗 CSV 合计约 **8.1 MB**（`RawData` 3.7 MB + `Data` 4.4 MB），Excel 工作簿 1.7 MB，而 `WaterQuality/Water Quality Pipeline/models/water_rf_4feat.joblib` 单文件就有 **70 MB**。26,007 条记录的 `Merge.csv` 为 1.4 MB。克隆或下载时请留意；仓库其余部分很小。
>
> `git status` 还会显示一个未跟踪的本地导出文件 `【2026-07】git提交记录_分工物证.txt`；它不属于仓库，下面的命令也不需要它。

## 5. 代码结构

### 5.1 分层

| 层 | 文件 | 职责 |
|---|---|---|
| **固件** | `firmware/cup_promini/`、`firmware/cup_ble/`、`firmware/cup_ble_bw16/` | 21 次 ADC 采样取中位数、pH/EC/浊度换算、水位 `wet`、115200 发 JSON 行、在 `0xFFE1` 上 BLE Notify |
| **边缘客户端** | `client/pages/index.vue`、`client/composables/`、`client/components/MetricCard.vue`、`client/types/reading.ts` | BLE/串口/Demo 输入、3 帧中位数、实时等级、采集状态机、报告提交、判级曲线 |
| **BFF** | `client/server/api/` | 代理链路 A/B、注入 `X-API-Key`、服务端高德逆地理编码、统一 `{code, message, data}` 封套 |
| **判级服务** | `WaterQuality/Water Quality Pipeline/app.py`、`WaterQuality/Water Quality Pipeline/models/*.joblib` | 启动时加载模型，提供 `/predict`、`/health`、`/info` |
| **研究流水线** | `WaterQuality/Water Quality Pipeline/train.save.py`、`main.py`、`compare.py`、`evaluate.py` | 训练/保存随机森林、Fano 诊断、熵权 TOPSIS 基线、特征子集 benchmark、批量评估 |
| **分析后端** | `part3-analytics-platform/server/api/v1/`、`part3-analytics-platform/src/` | 报告校验与入库、区域/地图/大屏聚合、K-means、LLM/LSTM 编排 |
| **大屏** | `part3-analytics-platform/pages/index.vue` | 高德点与多边形、KPI 条、报告流、聚类与提案面板 |
| **LLM 服务** | `Services/LLM/` | 由区域/点位/聚类快照组装 Prompt，调用 OpenAI 兼容接口，SQLite 记录缓存 |
| **LSTM 服务** | `Services/LSTM/` | 滚动序列存储、异常分、下一读数趋势、后台重训、热切换 |
| **数据** | `WaterQuality/RawData/`、`WaterQuality/Data/`、`WaterQuality/SHAP Analysis/` | 小时级原始 CSV、清洗合并数据、Excel 副本、SHAP 图 |

### 5.2 数据流

```mermaid
flowchart LR
    S["pH / EC / 浊度 / 水位"] --> PM["Pro Mini<br/>21 次采样取中位数"]
    PM -->|"JSON 行 115200"| ESP["ESP32-S3 BLE 桥接"]
    ESP -->|"0xFFE1 Notify"| CL["Nuxt 客户端<br/>rawMetrics + 帧缓冲"]
    CL -->|"逐字段 3 帧中位数"| BM["batchedMetrics"]
    BM --> EV["POST /api/evaluate"]
    EV --> BFF["Nuxt BFF"]
    BFF --> RF["FastAPI /predict"]
    RF -->|"grade / confidence"| EV
    BM --> CAP["采集状态机<br/>20 条有效样本"]
    CAP -->|"POST /api/reports"| BFF2["BFF：判级 + X-API-Key"]
    BFF2 --> RF
    BFF2 --> API["分析后端 /api/v1/reports"]
    API --> DB[("SQLite reports")]
    DB --> MAP["高德点位 / 区域聚合"]
    DB --> K["K-means 聚类"]
    DB --> LLM["LLM :8090"]
    DB --> LSTM["LSTM :8091"]
```

### 5.3 核心模块

| 文件 | 说明 |
|---|---|
| `client/composables/useBle.ts` | Web Bluetooth 封装。请求服务 `0xFFE0`，订阅 `0xFFE1`，把 JSON 解析成 `Metrics`；`rawMetrics` 供展示，滑动 3 帧缓冲生成 `batchedMetrics`；`wet` 从最新帧透传 |
| `client/composables/useSerial.ts` | Pro Mini 的 Web Serial 兜底（115200）。JSON 结构与 3 帧中位数同上；忽略 `#` 调试行 |
| `client/composables/useWqi.ts` | Demo 数据源：每 700 ms 产生 `random` 或 `stable` 帧，同样做 3 帧中位数，`wet` 模拟 |
| `client/composables/useEvaluate.ts` | 链路 A：监听 `batchedMetrics`，调 `/api/evaluate`，保留最近等级并向 `ratingTimeline` 追加时间点 |
| `client/composables/useCapture.ts` | `idle → collecting → done/error`：5 帧 CV 判稳、`均值 ± 2σ` 去离散、收满 20 条、逐条判级、众数评级（并列取较差等级）、中位数代表读数 |
| `client/composables/useReports.ts` | 链路 B：提交、列表、详情，均走 BFF |
| `client/server/api/evaluate.post.ts` | BFF 链路 A。只把 `metrics` 转给 `${pipelineBaseUrl}/predict`，再包封套 |
| `client/server/api/reports.post.ts` | BFF 链路 B。先调 Pipeline，规范化 `body.capture`，把 `raw_samples`、`grade`、`grade_index` 提升到顶层，带 `X-API-Key` 转发到 `${backendBaseUrl}/reports` |
| `client/server/api/geocode.get.ts` | BFF 逆地理编码，调用高德 `restapi.amap.com/v3/geocode/regeo`；Key 只在服务端，失败时返回 `未知区域` |
| `WaterQuality/Water Quality Pipeline/train.save.py` | 读取 `WaterQuality/Data/Merge.csv`（脚本内写作 `./Data/Merge.csv`），分层 80/20 划分，拟合 `StandardScaler` + `RandomForestClassifier(n_estimators=400, class_weight='balanced')`，保存模型与元数据 |
| `WaterQuality/Water Quality Pipeline/app.py` | 8080 端口的 FastAPI；`PredictRequest` 为 `temperature, ph, ec, turbidity`（`wet` 接收但不使用），`PredictResponse` 为等级/序号/置信度/各类概率 |
| `WaterQuality/Water Quality Pipeline/main.py` | 信息论诊断（互信息 + 用 `brentq` 解 Fano 下界）、熵权 TOPSIS 基线、随机森林、可选 `mord.LogisticAT` |
| `WaterQuality/Water Quality Pipeline/compare.py` | 三组特征子集（4 特征、去温 3 特征、全 9 特征）分别跑 Fano + TOPSIS + RF + 有序回归；已提交结果为 `WaterQuality/Water Quality Pipeline/experiment_comparison.csv` |
| `part3-analytics-platform/src/services/kmeansCluster.js` | 对 `[lat, lng]` 做 z-score K-means（受最大半径约束），对 `[tds, ec, turbidity, ph]` 做 K-means；输出凸包多边形、haversine 距离、高德逆地理编码 |
| `part3-analytics-platform/server/utils/snapshots.js` | 组装区域/点位/聚类快照，启动 LSTM 任务，把数据库行映射成 API 结构 |
| `Services/LLM/app.py` | 8090 端口的 FastAPI：`POST /api/v1/insights/generate`、记录列表/详情/删除、健康检查；支持 region、point、cluster 三种 scope |
| `Services/LSTM/app.py` | 8091 端口的 FastAPI：读数写入/查询、手动与自动训练、状态、清库、LLM 区域分析 |

## 6. 接口与配置

### 6.1 BLE GATT 与三帧聚合

| 项 | 值 |
|---|---|
| 服务 UUID | `0xFFE0`（`0000ffe0-0000-1000-8000-00805f9b34fb`） |
| 测量特征 | `0xFFE1`（`0000ffe1-0000-1000-8000-00805f9b34fb`），**Notify** |
| 广播名 | `AquaCup-01`（ESP32-S3 桥接） |
| 帧间隔 | 700 ms |
| 载荷 | UTF-8 JSON，每次通知一个对象 |
| 水位 | 两根探针导通时 `wet: true`；`wet: false` 的帧会被采集状态机丢弃 |
| 串口兜底 | 115200 波特，每行一个 JSON 对象，`#` 行忽略 |

```json
{"tds":320,"ph":7.20,"temperature":25.0,"turbidity":1.30,"ec":640,"wet":true}
```

缓冲区在每次聚合后只保留最新一帧。因此前三帧之后，**每两个新帧**产生一次新聚合（约 1.4 s）：客户端再收两帧，对每个数值字段取**三帧中位数**；`wet` 取最新帧，不参与投票。这样既能压掉单个异常 ADC 样本，又不会掩盖持续漂移。载荷大于 BLE 默认 20 字节 MTU，链路依赖浏览器/操作系统的 MTU 协商；`useBle.ts` 没有显式请求 MTU，也没有序号、校验和或应用层分片。

### 6.2 GB 3838-2002 等级表

| 序号 | 等级 | 本项目中的含义 |
|---:|---|---|
| 0 | Ⅰ类 | 源头水 / 国家自然保护区 |
| 1 | Ⅱ类 | 集中式饮用水源地一级保护区 |
| 2 | Ⅲ类 | 集中式饮用水源地二级保护区 |
| 3 | Ⅳ类 | 一般工业用水区 |
| 4 | Ⅴ类 | 农业用水区 |
| 5 | 劣Ⅵ类 | 污染水体 |

模型预测的就是这六个有序类别；`grade_index` 是数组下标，不是连续分数。有两点领域口径必须说明。第一，GB 3838-2002 是**地表水环境质量标准**，不是生活饮用水标准 GB 5749-2022：Ⅰ–Ⅲ 类描述的是水源水质量，不构成"可直饮"证明。第二，标准里最差一级写作**劣Ⅴ类**，而代码、模型顺序和 UI 使用**劣Ⅵ类**；0–5 的编号不受影响。

### 6.3 随机森林配置

| 参数 | 取值 |
|---|---|
| 特征及顺序 | `水温(℃)`、`pH(无量纲)`、`电导率(μS/cm)`、`浊度(NTU)` |
| 树数 / 深度 | 400 / 不限 |
| 类别权重 | `balanced` |
| 预处理 | 在训练集上拟合 `StandardScaler` |
| 划分 | 80/20，分层，`random_state=42` |
| 产物 | `WaterQuality/Water Quality Pipeline/models/water_rf_4feat.joblib`（70 MB）、`WaterQuality/Water Quality Pipeline/models/water_metadata.joblib` |
| 文档记录的留出集指标 | Acc 74.1%、±1 97.3%、QWK 0.869、MAE 0.316（±1 的口径冲突见 §9） |
| 信息论上限 | Fano 下界 78.8%；互信息 0.475 bits（EC）、0.275（pH）、0.171（浊度）、0.129（水温） |

### 6.4 环境变量

| 服务 | 变量 |
|---|---|
| `client` | `BACKEND_BASE_URL`（分析后端基址，示例 `http://localhost:4000/api/v1`）、`BACKEND_API_KEY`、`PIPELINE_BASE_URL`（默认 `http://localhost:8080`）、`NUXT_PUBLIC_DEMO_MODE`（`true`/`false`）、`NUXT_PUBLIC_AMAP_KEY`（可选覆盖；高德 Key 常规来自 `config/amap.json` 的 `webServiceKey`，由 BFF 在服务端读取） |
| `part3-analytics-platform` | `PORT`（4000）、`NODE_ENV`、`DB_PATH`（`./data/analytics.sqlite`）、`DEFAULT_CITY`（`beijing`）、`ALLOW_SHORT_SAMPLES`（正式演示应保持 `false`）、`AMAP_KEY` / `AMAP_WEB_KEY`（可选覆盖；常规来自 `config/amap.json` 的 `webServiceKey` / `webApiKey`）、`AMAP_REVERSE_URL`、`AMAP_TIMEOUT_MS`、`LLM_SERVICE_URL`（8090）、`LLM_TIMEOUT_MS`、`LLM_CACHE_TTL_HOURS`、`LSTM_SERVICE_URL`（8091）、`LSTM_TIMEOUT_MS` |
| `Services/LLM` | `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`（`https://api.xinyunai.net/v1`）、`MODEL`（`gpt-5.5`）、`MAX_TOKENS`（2048）、`TEMPERATURE`（0.6）、`REQUEST_TIMEOUT`（30 s）、`CACHE_TTL`（21600 s） |
| `Services/LSTM` | `LSTM_DB_PATH`、`MODEL_DIR`、`SEQ_LEN`（8）、`MIN_TRAIN_POINTS`（20）、`TRAIN_EVERY_NEW_POINTS`（10）、`MAX_TRAIN_POINTS`（5000）、`RANDOM_KEEP_RATIO`（0.8）、`TRAIN_EPOCHS`（20）、`BATCH_SIZE`（64）、`ANOMALY_Z_THRESHOLD`（2.5）、`TREND_DEADBAND_RATIO`（0.01）、`DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`MODEL` |

仓库里没有提交任何密钥：两个高德 Key 都放在 `config/amap.json`（已 gitignore），仓库里只有占位模板 `config/amap.example.json`。把它复制为 `config/amap.json` 并填入自己的 Key，客户端 BFF 与分析平台都会读取这个文件。曾经出现在 `client/.env.example` 里的真实 Key 已不在当前树中。

### 6.5 API 路由

| 服务 | 路由 |
|---|---|
| Pipeline :8080 | `POST /predict`、`GET /health`、`GET /info` |
| 客户端 BFF :3000 | `POST /api/evaluate`、`POST /api/reports`、`GET /api/reports`、`GET /api/reports/{id}`、`GET /api/geocode` |
| 分析后端 :4000 | `GET /api/v1/health`；`GET/POST /api/v1/reports`、`GET /api/v1/reports/{report_id}`；`GET /api/v1/map/points`、`GET /api/v1/map/districts`；`GET /api/v1/dashboard/overview`、`GET /api/v1/dashboard/trend`；`POST /api/v1/insights/generate`、`GET /api/v1/insights/records`、`GET /api/v1/insights/records/{id}`、`DELETE /api/v1/insights/records`；`GET /api/v1/analysis/clusters`、`POST /api/v1/analysis/clusters/kmeans`；`GET/POST /api/v1/analysis/lstm/jobs`、`GET /api/v1/analysis/lstm/jobs/{job_id}`；`GET /api/v1/geo/reverse` |
| LLM :8090 | `POST /api/v1/insights/generate`、`GET /api/v1/insights/records`、`GET /api/v1/insights/records/{id}`、`DELETE /api/v1/insights/records`、`GET /health` |
| LSTM :8091 | `POST /api/v1/lstm/readings`、`GET /api/v1/lstm/readings`、`POST /api/v1/lstm/train`、`GET /api/v1/lstm/status`、`POST /api/v1/lstm/admin/clear-database`、`POST /api/v1/lstm/analysis/generate`、`GET /health` |

Pipeline 返回裸对象，其余服务统一使用 `{code, message, data}` 封套；BFF 负责适配。核心预测契约是：

```json
POST http://localhost:8080/predict
{"temperature":22.5,"ph":7.2,"ec":350,"turbidity":15,"wet":false}

{"grade":"Ⅲ类","grade_index":2,"confidence":0.8721,
 "probabilities":{"Ⅰ类":0.0,"Ⅱ类":0.0473,"Ⅲ类":0.8721,"Ⅳ类":0.0684,"Ⅴ类":0.0122,"劣Ⅵ类":0.0}}
```

`wet` 会被接收，但模型不使用；只有上面四个特征进入森林。报告契约另外要求 `device_id`、`location {lat, lng, region}`、`water_type`（`tap/river/lake/well/purified/mineral/boiled/other` 之一）、`authenticity_confirmed`、`capture {raw_samples, metrics, grade, grade_index, grade_agreement, stability}`、`user_note` 与 `measured_at`。分析后端只接受恰好 20 条 `raw_samples`（除非 `ALLOW_SHORT_SAMPLES=true`）且 `authenticity_confirmed === true` 的报告。

## 7. 快速开始

前置条件：

- Node.js **>= 20.19.0**（`client/package.json` 声明）；npm 或 pnpm 均可。仓库同时跟踪 `package-lock.json` 和 `pnpm-lock.yaml`，请选定一种包管理器并保持一致。
- Python 3，安装 `fastapi`、`uvicorn`、`joblib`、`scikit-learn`、`pandas`、`numpy`。Pipeline 没有 `requirements.txt`；LLM README 的测试环境是 `/usr/bin/python3`（3.9）。
- 用 Chrome 或 Edge，访问 `localhost` 或 HTTPS，才能使用 Web Bluetooth/Web Serial；其他浏览器会显示"不支持"。
- 可选：高德 Web 服务 Key，用于真实逆地理编码；没有 Key 时地址回退为 `未知区域`。

```bash
git clone https://github.com/139167/sdg6_cup_client.git
cd sdg6_cup_client

python3 -m venv .venv && source .venv/bin/activate
pip install fastapi "uvicorn[standard]" joblib scikit-learn pandas numpy
```

**0. 填入自己的高德 Key（可选；需要真实地址与在线地图时必填）。**

```bash
cp config/amap.example.json config/amap.json
$EDITOR config/amap.json      # webServiceKey = Web 服务 Key，webApiKey = JS API Key
```

`config/amap.json` 已被 gitignore。不填时 BFF 返回 `未知区域`、大屏回退到散点视图，其余功能不受影响。环境变量（`NUXT_PUBLIC_AMAP_KEY`、`AMAP_KEY`、`AMAP_WEB_KEY`）仍可覆盖文件中的值。

**1. 启动判级服务（端口 8080）。** 70 MB 的 joblib 模型已在仓库中，无需训练。

```bash
cd "WaterQuality/Water Quality Pipeline"
python -m uvicorn app:app --host 0.0.0.0 --port 8080
curl http://localhost:8080/health          # {"status":"ok","model":"4feat"}
```

**2. 启动分析后端（端口 4000）。**

```bash
cd part3-analytics-platform
npm install
cp .env.example .env
npm run seed                               # 216 条种子报告，北京 12 区
npm run dev                                # http://localhost:4000
```

**3. 启动客户端（端口 3000）。**

```bash
cd client
npm install
cp .env.example .env
npm run dev                                # http://localhost:3000
```

打开 `http://localhost:3000`，保持 **Demo 模式**开启（示例 env 中 `NUXT_PUBLIC_DEMO_MODE=true`），按"实时等级 → 开始记录 → 等 20 条稳定样本 → 提交报告"走一遍。要用硬件时关闭 Demo，在 Chrome/Edge 中连接水杯；或把链路切到 Serial，选择 115200 的 Pro Mini 串口。

分析后端的 `npm run dev` 会经过 `scripts/run-nuxt.mjs` 定位 `nuxi`；如果 npm 安装后无法解析，改用 `npm run dev:plain`。

> 两条报告 **GET** 代理目前会在 `BACKEND_BASE_URL` 后再次拼接 `/api/v1`，而 `reports.post.ts` 把它视为已经以 `/api/v1` 结尾（见 §12）。使用示例值时，判级与提交可用，但经 BFF 的历史列表加载预期会失败，直到其中一侧被修正。

可选服务，另开终端：

```bash
cd Services/LLM
pip install -r requirements.txt
cp .env.example .env                       # 填入 DEEPSEEK_API_KEY
python -m uvicorn app:app --host 0.0.0.0 --port 8090

cd Services/LSTM
pip install -r requirements.txt
cp .env.example .env
python -m uvicorn app:app --host 0.0.0.0 --port 8091
```

## 8. 复现与使用

| 任务 | 命令 | 产出 |
|---|---|---|
| 训练并保存 4 特征森林 | `cd WaterQuality && python "Water Quality Pipeline/train.save.py"` | `WaterQuality/Water Quality Pipeline/models/water_rf_4feat.joblib`、`WaterQuality/Water Quality Pipeline/models/water_metadata.joblib` |
| 打印保存的指标 | `cd "WaterQuality/Water Quality Pipeline" && python evaluate.py` | 从模型元数据读取 Acc / ±1 / QWK / MAE |
| 评估带标签 CSV | `cd "WaterQuality/Water Quality Pipeline" && python evaluate.py --csv models/test/test.csv` | `<name>_predicted.csv`，含等级、置信度、各类概率 |
| Fano + TOPSIS + RF + 有序回归 | `cd WaterQuality && python "Water Quality Pipeline/main.py"` | 控制台报告（互信息、Fano 下界、TOPSIS 权重、混淆矩阵） |
| 特征子集 benchmark | `cd WaterQuality && python "Water Quality Pipeline/compare.py"` | 控制台报告；已记录结果为 `WaterQuality/Water Quality Pipeline/experiment_comparison.csv` |
| 四特征 SHAP（已提交图） | `cd WaterQuality && python "Water Quality Pipeline/models/shap report/main.py"` | 同目录下的 `shap_global_importance.png`、`shap_per_class.png`、`shap_beeswarm_worst.png` |
| 九特征 SHAP 图 | `cd WaterQuality && python "SHAP Analysis/Full Analysis.py"` | 交互图；已提交副本在 `WaterQuality/SHAP Analysis/Full Factor/`（9 特征） |
| 灌入大屏种子 | `cd part3-analytics-platform && npm run seed` | `DB_PATH` 指向的 SQLite 数据库中 216 条 `is_seed=1` 报告 |
| 重置大屏数据库 | `cd part3-analytics-platform && node scripts/reset-db.mjs && node scripts/clear-data.mjs --seed` | 空 schema，随后重新灌入 216 条种子报告 |
| 对报告做 K-means | `curl -X POST http://localhost:4000/api/v1/analysis/clusters/kmeans -H 'Content-Type: application/json' -d '{"water_k":4,"geo_max_radius_m":1000}'` | 地理/水质聚类、多边形与成员 |
| LSTM 写入读数 | `curl -X POST http://localhost:8091/api/v1/lstm/readings -H 'Content-Type: application/json' -d '{"device_id":"cup-001","metrics":{"temperature":25.3,"ph":7.2,"ec":684,"turbidity":1.2}}'` | 异常标志、下一步趋势、训练状态 |
| LLM 区域提案 | `curl -X POST http://localhost:8090/api/v1/insights/generate -H 'Content-Type: application/json' -d '{"scope":"region","region":"海淀区","region_snapshot":{...}}'` | Markdown 提案、缓存记录 id |
| 烧录固件 | 用 Arduino IDE 打开 `firmware/cup_promini/cup_promini.ino` 与 `firmware/cup_ble/cup_ble.ino` | Pro Mini JSON 源端；ESP32-S3 BLE 设备 `AquaCup-01` |

有两个容易踩的路径假设。`train.save.py` 和 `compare.py` 通过 `./Data/Merge.csv` 读取 `WaterQuality/Data/Merge.csv`，必须在 `WaterQuality/` 下运行，而不是在 `Water Quality Pipeline/` 里。FastAPI 按 `app.py` 所在目录解析模型，所以从任何目录启动都可以。大屏 seed 对 `report_id` 使用 `INSERT OR IGNORE`，重复执行不会把 216 条变成 432 条。

SHAP 命令还需要 `shap`、`matplotlib` 和 `seaborn`，它们不在快速开始的安装清单里。`mord` 是可选项，只用于 `main.py` / `compare.py` 的有序回归基线。

## 9. 代码与文档对应关系

| 文档说法 | 代码 / 数据 | 状态 |
|---|---|---|
| GB 3838-2002 六级输出 | `client/types/reading.ts`、`WaterQuality/Water Quality Pipeline/app.py` | ✅ 已实现（最差一级标为劣Ⅵ类，见 §6.2） |
| BLE 服务 `0xFFE0`、测量特征 `0xFFE1` Notify | `firmware/cup_ble/cup_ble.ino`、`client/composables/useBle.ts` | ✅ 一致 |
| 三帧中位数聚合 | `useBle.ts`、`useSerial.ts`、`useWqi.ts` | ✅ 三条输入路径均已实现 |
| 20 条稳定样本、CV 阈值、2σ 去离散 | `client/composables/useCapture.ts` | ✅ 已实现 |
| 随机森林 400 棵树、4 特征 | `WaterQuality/Water Quality Pipeline/train.save.py` | ✅ 已实现 |
| Acc 74.1%、±1 97.3% | `WaterQuality/Water Quality Pipeline/README.md`、`API_DESIGN.md` | ⚠️ Acc 与 `WaterQuality/Water Quality Pipeline/Data Report/` 的 74.1% 一致；±1 在该报告和 `WaterQuality/Water Quality Pipeline/experiment_comparison.csv` 中是 **95.1%**，不是 97.3% |
| `Merge.csv` 行数 | `WaterQuality/Data/Merge.csv`、`WaterQuality/Water Quality Pipeline/README.md` | ✅ 已更正为 26,008 个数据行 / 26,007 条记录；此前的 4,308 是第一批爬取数据 |
| Pipeline 文件名为 `api.py`、`model.main.py`、`model.compare.py` | 实际为 `app.py`、`main.py`、`compare.py` | ⚠️ `WaterQuality/Water Quality Pipeline/README.md` 仍用旧名 |
| :4000 的 Express 后端 | `part3-analytics-platform/src/index.js`（历史 Express） | ⚠️ 实际运行的是 `part3-analytics-platform/server/api/v1/` 下的 Nuxt Nitro；Express 路由仅作参考保留 |
| `ANALYTICS_DESIGN.md`：设计阶段，React + deck.gl 大屏 | `part3-analytics-platform/pages/index.vue` | ⚠️ 落地为 Nuxt 3 + Vue 3 + 高德 JS API；设计文档不等于实现 |
| LLM 使用 DeepSeek | `Services/LLM/.env.example` | ⚠️ 默认是经 `api.xinyunai.net` 中转的 `gpt-5.5`；若 Key 支持，可把 `MODEL` 改为 DeepSeek 模型 |
| `POST /reports` 返回 `llm_report` | `client/server/api/reports.post.ts`、`part3-analytics-platform/server/api/v1/reports.post.js` | ⚠️ 报告入库不调用 LLM；`llm_report` 由 `/api/v1/insights/generate` 单独生成 |
| 历史页在 `/history` | `client/pages/history.vue` | ✅ 跳转到 `/#reports`；历史已合并进首页 |
| 无硬件可用 Demo 模式 | `client/composables/useWqi.ts`、`NUXT_PUBLIC_DEMO_MODE` | ✅ 帧结构与 3 帧中位数与 BLE 一致 |
| 仓库中没有真实高德 Key | `config/amap.example.json`、`client/nuxt.config.ts`、`part3-analytics-platform/src/config.js` | ✅ 仓库里只有占位模板；`config/amap.json` 已 gitignore，启动时读取 |
| `analytics.sqlite` 和 `pnpm-lock 2.yaml` 被跟踪 | git 索引 | ✅ 当前索引中已不跟踪；没有 SQLite 文件，也没有遗留的 `pnpm-lock 2.yaml` |

## 10. 数据与模型来源

### 10.1 从公开监测平台到 `Merge.csv`

`WaterQuality/RawData/FetchData.py` 从国家地表水水质自动监测平台（`https://szzdjc.cnemc.cn:8070/GJZ/...`，`POST /GJZ/Ajax/Publish.ashx`）爬取小时级 CSV。目录里共有 **25 个小时级快照**，从 `2026-07-21-1100.csv` 到 `2026-07-22-1200.csv`（缺 2026-07-21 12:00），合计 **35,010 条记录**、16 列（省份、流域、断面、时间、等级、9 个水质参数、叶绿素 α、藻密度）。

`WaterQuality/RawData/DataProcessing.py` 把 `--` 转为 `NaN`，删除 6 个非模型列（`省份`、`流域`、`断面名称`、`监测时间`、`叶绿素α(mg/L)`、`藻密度(cells/L)`），再删除剩余列中任一缺失的行。已提交的脚本硬编码处理一个小时级文件（`2026-07-22-1200.csv`），其余 24 个清洗 CSV 按同一配方生成，最后汇总为 `WaterQuality/Data/Merge.csv`：

- 表头之外 **26,008 个数据行 / 26,007 条非空记录**。文件在第 4,310 行有一条空分隔行，所以 `wc -l` 报 26,009，旧文档引用的 4,308 则是分隔行之前的第一批数据。
- 10 列：标签 `水质类别` 加 9 个实测参数。
- 类别计数：Ⅱ类 8,562、Ⅲ类 6,556、Ⅳ类 5,305、Ⅴ类 2,149、劣Ⅵ类 2,081、Ⅰ类 1,354。
- `WaterQuality/Data/数据集excel版.xlsx` 是同一份数据的 1.7 MB Excel 副本。

这条来源链解释了一个关键矛盾：`WaterQuality/Water Quality Pipeline/Data Report/*.txt` 的输出是在 `Merge.csv` 只有 4,308 行（第一批数据）时生成的，之后其余小时级文件才被追加。74.1% 是那一版快照的文档指标，不是对 26,007 条新数据重新评估的结果。

### 10.2 模型与 SHAP 产物

`WaterQuality/Water Quality Pipeline/train.save.py` 是产出线上模型的脚本；`main.py` 是给出 Fano 下界与 TOPSIS 基线的研究流水线；`compare.py` 产出 4/3/9 特征对比。`WaterQuality/Water Quality Pipeline/models/test/test.csv`（20,562 条带标签数据）与 `WaterQuality/Water Quality Pipeline/models/test/test_predicted.csv` 是已提交的评估产物，但 `WaterQuality/Water Quality Pipeline/Data Report/Model Predict Report.txt` 写的是 6,428 个样本、95.6%——这两个产物没有在本次清理中重新生成，来源未对齐。请把 74.1% 当作唯一有文档记录的留出集结果。

已提交的四特征图来自 `WaterQuality/Water Quality Pipeline/models/shap report/main.py`：它按 75/25 划分复现 400 棵树模型，再用 `shap.TreeExplainer` 解释。`SHAP Analysis/Partial Analysis.py` 用 300 棵树、深度 12 的更小森林重做四特征分析，`Full Analysis.py` 用同样的小森林做九特征版本。`WaterQuality/Water Quality Pipeline/Data Report/SHAP Report.txt` 记录了一次四特征运行：准确率 82.3%，SHAP 张量为 1,607 个样本（更早的快照），平均 |SHAP| 占比为 pH 34.1%、EC 30.0%、浊度 18.4%、水温 17.4%——这是与线上 80/20 模型不同的模型，所以这些百分比描述的是特征归因，不是模型准确率。已提交的四特征图在 `WaterQuality/Water Quality Pipeline/models/shap report/`，九特征图在 `WaterQuality/SHAP Analysis/Full Factor/`。

### 10.3 数据使用条款

爬取数据来自公开的政府监测平台，`FetchData.py` 注明"仅供学习研究使用"。仓库的 MIT 许可覆盖作者代码，不覆盖上游数据；再分发 `WaterQuality/RawData/` 或 `WaterQuality/Data/Merge.csv` 之前请核对平台条款。`firmware/参考程序/` 下的厂商参考程序同样遵循其原始条款。

## 11. 硬件、部署与安全

### 11.1 接线与固件分工

| 信号 | Pro Mini 引脚 | ESP32-S3 引脚 | 说明 |
|---|---|---|---|
| pH（PH4502C `Po`） | `A0` | — | 5 V 传感器，Pro Mini 10 位 ADC |
| TDS / EC | `A1` | — | EC 多项式换算，TDS = EC × 0.5 |
| 浊度 | `A2` | — | 温度补偿后 `NTU = -865.68 × V + 3347.19` |
| 水位 | `D7` | — | 两根探针；导通到 VCC 即 `wet = true` |
| Pro Mini TX → ESP32 RX | `D1` | `GPIO18`（UART1 RX） | 115200、8N1；5 V 打 3.3 V 建议分压或电平转换 |
| Pro Mini RX ← ESP32 TX | `D0` | `GPIO17`（UART1 TX） | 可选，桥接固件基本不下发命令 |

直采版本（`firmware/cup_ble_bw16/`，目录名是历史遗留，代码已改为 ESP32/NodeMCU-32S）使用 `GPIO34` 接 pH、`GPIO35` 接 TDS/EC、`GPIO32` 接浊度、`GPIO27` 接水位，全部落在 ADC1 上，避开 ADC2 与 Wi-Fi/BLE 的冲突。

固件每次读 21 个 ADC 样本并取排序后的中位数，再做换算。Pro Mini 版本目前使用**合成的 pH 与温度**（`fakePh()`、`fakeTemperature()`），不是标定后的读数；EC 与浊度由真实 ADC 计算。ESP32 直采版本把温度固定为 25 ℃。固件中的标定常数（`PH_NEUTRAL_VOLTAGE = 2.294`、`PH_VOLTS_PER_PH = 0.18`、`TURBIDITY_K_VALUE = 3347.19`、`TDS_FACTOR = 0.5`）只是起点，不是完成的标定。

### 11.2 部署约束

- **Web Bluetooth 与 Web Serial 只在 Chromium 系浏览器、`localhost` 或 HTTPS 下可用。** 用普通 HTTP 部署到局域网，页面能打开，但连不上水杯。
- 客户端开发服务监听 `0.0.0.0:3000`，分析平台监听 `0.0.0.0:4000`，Pipeline 监听 `0.0.0.0:8080`；浏览器只需要访问客户端，而客户端服务端必须能访问 Pipeline 和分析后端。
- 大屏用 `config/amap.json` 的 `webApiKey`（或 `AMAP_WEB_KEY` / `AMAP_KEY`）从 `webapi.amap.com` 加载高德 JS API；没有 Key 时显示 fallback 散点视图，不会直接崩。
- 安全边界：后端 API Key 只在服务端（`BACKEND_API_KEY` 由 BFF 消费）；客户端 BFF 使用的高德 Web 服务 Key 只在服务端（`nuxt.config.ts` 的 `amapKey`，取自 `config/amap.json`）；大屏的 `AMAP_WEB_KEY` 是浏览器 Key，必须按域名限制；LLM Key 只放在由 `Services/LLM/.env.example` 复制出的 `.env`（已 gitignore）；没有密钥被提交。鉴权只有一个静态 `X-API-Key`；没有账号、限流，也没有本地服务之间的 TLS。不要把 4000 或 8080 直接暴露到公网。

## 12. 局限与后续工作

1. **传感器可信度是最大短板。** Pro Mini 版本伪造 pH 与温度；ESP32 版本把温度固定为 25 ℃。EC 与浊度使用单点常数，仓库里没有标准液标定记录（pH 4.00/6.86、342 ppm 或 1413 µS/cm、福尔马肼浊度）。水位探针在 D7/GPIO27 上读取，但物理接线未在本仓库中验证。等级是筛查结果，不是测量结果。
2. **GB 3838-2002 不是饮用水标准。** Ⅰ–Ⅲ 类表示水源水质量，不构成可直饮证明。UI 里的"矿泉感""能救"等文案是展示语言，不是法规表述。
3. **模型受信息量限制。** 四个廉价参数给出 74.1% 准确率，Fano 上限 78.8%。±1 容错在文档中同时写作 97.3% 和 95.1%，且没有在 26,007 条新数据上评估的记录。9 特征对比的 99.1% 无法部署到水杯上。
4. **部分评估产物比数据更旧。** `WaterQuality/Data/Merge.csv` 已有 26,007 条记录，而 `Data Report/*.txt` 的输出来自 4,308 行的第一批数据；`WaterQuality/Water Quality Pipeline/models/test` 产物是 20,562 行，而打印报告写 6,428 个样本。26,008 这个数字把空分隔行也算进去了。
5. **BLE 载荷没有完整性层。** JSON 依赖系统对默认 20 字节 MTU 的协商，没有序号、校验和、分片或重传。丢一帧就是少一帧；3 帧中位数能压掉一个坏帧，但检测不到丢帧。
6. **报告提交没有离线队列。** `onSubmit` 失败只弹提示，本地不缓存；上传失败只能手动重试，没有本地缓存或后台同步。
7. **逐报告 LLM 没有接通。** `POST /api/reports` 返回的是分析后端的报告记录；LLM 提案由 `/api/v1/insights/generate` 单独生成并缓存。`API_DESIGN.md` 中"提交响应里带 `llm_report`"目前只是设计目标。
8. **GET 代理与 POST 代理的基址口径不一致。** `client/server/api/reports.get.ts` 和 `client/server/api/reports/[id].get.ts` 会在已含 `/api/v1` 的基址后再次拼接，使用示例 env 时历史列表预期会失败。需要修正其中一侧或统一基址。
9. **分析后端是单用户演示形态。** SQLite、单个静态 API Key、无角色、无限流、无 WebSocket（大屏按需刷新并轮询 LSTM 任务），`part3-analytics-platform/src/routes/` 下的 Express 只是历史实现，不是运行中的服务。
10. **K-means 只做描述，没有验证。** `k` 由规模和半径启发式决定；没有 silhouette、稳定性检验或真值。聚类多边形是加过 padding 的凸包，不是行政区边界。
11. **没有自动化测试或 CI。** 仓库没有测试运行器、lint 门禁，也没有端到端延迟或实地试验。这份 README 里的每个数字都是静态配置、文档说法或直接统计。
12. **清理是工作区提交，不是历史重写。** `main` 比 `origin/main` 多 1 次提交；旧的真实高德 Key 仍留在更早的历史里，只是当前树中已没有。若带完整历史公开，应轮换该 Key。
13. **爬虫关闭了 TLS 证书校验。** `WaterQuality/RawData/FetchData.py` 因监测端点使用旧证书而设置 `session.verify = False`。这是对单一已知主机的例外，不应复制到其他请求。
14. **判级接口只支持单条。** `POST /predict` 只接收一个 `PredictRequest`，没有批量路由；批量评估要走 `evaluate.py` 或客户端循环。

按改进收益排序的后续工作：用标准液标定 pH/EC/浊度并加真实温度探头（DS18B20）；用 26,007 条 `Merge.csv` 重新生成数据、模型和报告并统一数字；为 BLE 加序号/CRC 或紧凑二进制帧；加离线重试队列；修正并测试 BFF 的 GET 路径；把 `/reports` 与 LLM 生成合并为一个异步任务；为采集状态机和 API 契约补小型测试；在任何多用户部署前把 SQLite 换成 PostgreSQL 并加鉴权。

## 13. 引用、许可与致谢

### 引用

```bibtex
@misc{aquapulse2026,
  author       = {Mi, Xiaotong and Li, Haozhe},
  title        = {AquaPulse 水脉杯: a BLE water-quality cup and analytics stack},
  year         = {2026},
  howpublished = {Peking University A-Plan, SDG-6 track},
  url          = {https://github.com/139167/sdg6_cup_client}
}
```

### 许可

作者原创代码以 **MIT License** 发布，版权归 2026 年宓孝同、李昊哲所有，见 [LICENSE](LICENSE)。该许可不覆盖 `WaterQuality/RawData/` 与 `WaterQuality/Data/` 下的爬取数据，也不覆盖 `firmware/参考程序/` 下的厂商参考程序；它们遵循各自的上游条款。

### 致谢

本项目为北京大学"A 计划" SDG-6 赛道的双人作品。训练数据来自中国环境监测总站国家地表水水质自动监测平台；大屏使用高德地图；技术栈依赖 Nuxt、Vue、FastAPI、scikit-learn、SHAP、better-sqlite3 与 PyTorch。感谢这些项目的维护者。
