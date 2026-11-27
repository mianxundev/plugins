# plugins

各种工具组件的集合。目前主要是 **Operit ToolPkg**（`.toolpkg`），以后也可能放别的平台的组件。

## 目录

| 组件 | 平台 | 说明 |
|---|---|---|
| [`device_brief/`](device_brief/) | Operit ToolPkg | 设备速览：一条命令拿到设备与网络状态 |

## 怎么用

每个组件目录下都有自己的 `README.md`，写清了功能、参数、输出示例和安装步骤。想用哪个直接进那个目录看。

## 开发约定

- 一个组件一个目录，目录名和功能对应，不带平台名
- 包 ID 用 `com.norma.<功能>` 命名，不从属任何平台品牌
- `types/`（宿主类型声明）不进仓库，用 `tools/fetch-types.sh` 现拉
- 构建产物 `dist/` 会提交，方便不改代码直接用

## 通用脚本

```bash
# 拉取 Operit 宿主类型声明（25 个 .d.ts）到 ./types
bash tools/fetch-types.sh

# 构建某个组件
cd device_brief && npm install && cd ..
bash tools/build.sh device_brief
```

产物会出现在组件目录下，文件名取自 `manifest.json` 里的 `toolpkg_id`。

`/sdcard` 是 exFAT，不支持 symlink，`npm install` 必须在 Linux 文件系统里跑。手机上的做法是在 proot（Termux/Ubuntu）里 clone 和构建，再把产物复制到 `/sdcard`。
