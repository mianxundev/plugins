# 设备速览 Device Brief

一个 Operit 工具包（ToolPkg）：一条命令拿到设备与网络状态，排查「为什么 API 不通」时不用来回问。

## 包含的工具

### `device_brief`

无参数。输出：机型、Android 版本、屏幕、内存、存储、电量、网络类型、出口 IP、当前前台应用。

```
【设备】
  型号      HONOR YOK-AN10
  系统      Android 12 (SDK 31)
  屏幕      1236x2562 @ 2.7625dpi
  内存      可用 1.55 GB / 共 7.29 GB
  存储      可用 13.30 GB / 共 225.92 GB
  电量      73%
  网络类型  Mobile data

【出口 IP】
  95.111.212.246  Santa Clara California US  AS25697 UpCloud USA Inc
```

### `net_probe`

参数：`hosts`（可选，英文逗号分隔的域名，最多 12 个；留空探测 api.github.com / github.com / www.google.com / www.baidu.com）。

输出出口 IP、DNS 配置、每个域名的 HTTP 状态码与 DNS / TLS / 总耗时，最后给一句结论。

```
【出口 IP】
  95.111.212.246  Santa Clara US  AS25697 UpCloud USA Inc
【DNS 配置】
  nameserver 8.8.8.8
  nameserver 223.5.5.5
【连通性】
  ✅ api.github.com  HTTP 200  DNS 6ms  TLS 361ms  总 877ms
  ✅ github.com  HTTP 200  DNS 14ms  TLS 378ms  总 2812ms
结论：2 / 2 个目标正常
```

## 为什么做这个

Operit 的脚本运行在隐藏终端里，可能落在 Android shell，也可能落在 Ubuntu proot。两者 curl / getprop / dumpsys 的可用性不一样。这个包对每项能力都做了降级兜底：

| 能力 | 首选 | 兜底 |
|---|---|---|
| HTTP | `curl`（PATH 内） | `/system/bin/curl` |
| DNS | `getprop net.dns*`（Android） | `/etc/resolv.conf`（proot） |
| 前台应用 | `dumpsys window` | `dumpsys activity activities` |

## 包结构

```
com.norma.device_brief.toolpkg (ZIP)
├── manifest.json              # toolpkg_id / version / subpackages
├── main.js                    # 主入口：仅导出 registerToolPkg()，不注册 UI
└── packages/
    └── device_brief.js        # 子包：两个工具的编译产物（含 METADATA 头）
```

## 从源码构建

```bash
# 1) 拉宿主类型声明（仓库根目录执行，25 个 .d.ts 落到 ./types）
bash tools/fetch-types.sh

# 2) 装依赖（本组件目录执行）
cd device_brief && npm install && cd ..

# 3) 构建（仓库根目录执行）
bash tools/build.sh device_brief
```

产物：`device_brief/com.norma.device_brief.toolpkg`，文件名取自 `manifest.json` 的 `toolpkg_id`。

注意：`/sdcard` 是 exFAT，不支持 symlink，`npm install` 会报 EACCES。必须在 Linux 文件系统（Termux proot 或电脑）里构建，再把产物复制到手机。

## 仓库里的位置

```
plugins/                        ← 仓库根
├── README.md
├── tools/
│   ├── fetch-types.sh          拉宿主类型声明（通用）
│   └── build.sh                构建指定组件（通用）
├── types/                      25 个 .d.ts，不进仓库，脚本现拉
└── device_brief/               本组件
    ├── manifest.json           ToolPkg 清单
    ├── package.json            构建依赖
    ├── tsconfig.json
    ├── src/main.js             主入口，必须导出 registerToolPkg()
    ├── src/device_brief.ts     ← 唯一需要改的源文件
    ├── dist/                   编译产物（已提交）
    └── README.md
```

新增组件：在仓库根建一个同名目录，放 `manifest.json` + `src/`，然后 `bash tools/build.sh <目录名>`。

## 安装

正式安装：Operit → 工具包 → 导入本地包，选择 `com.norma.device_brief.toolpkg`。

**装完必须手动启用子包**，否则只有容器被登记、工具是空的。包管理里会看到两条：

| 条目 | 说明 |
|---|---|
| `com.norma.device_brief` | 容器，`toolCount=0` 是正常的 |
| `device_brief` | 子包，`toolCount=2`，**要在这里打开开关** |

推荐用平台自带工具一次装好（会自动启用子包并激活）：

```
operit_editor:debug_install_toolpkg
  source_path = /sdcard/Download/com.norma.device_brief.toolpkg   # 你把包放哪就写哪
  reset_subpackage_states = true
  activate_subpackages = device_brief
```

装完当次对话就能直接调用，不用重开。

纯命令行安装（Shizuku / root）：

```bash
P=/sdcard/Android/data/com.ai.assistance.operit/files/packages
cp com.norma.device_brief.toolpkg $P/
am broadcast -a com.ai.assistance.operit.DEBUG_INSTALL_TOOLPKG \
  -n com.ai.assistance.operit/.core.tools.packTool.ToolPkgDebugInstallReceiver \
  --include-stopped-packages \
  --es package_name com.norma.device_brief \
  --es file_path $P/com.norma.device_brief.toolpkg \
  --ez reset_subpackage_states true
```

这条路只做「装包」，**不会启用子包**，之后还得在包管理里勾一次，或再发一次 EXECUTE_JS 手动测。

## 调试单个函数（不开新对话也能测）

```bash
D=/sdcard/Android/data/com.ai.assistance.operit/js_temp
mkdir -p $D
cp dist/device_brief.js $D/t.js
printf '{}' > $D/p.json
am broadcast -a com.ai.assistance.operit.EXECUTE_JS \
  -n com.ai.assistance.operit/.core.tools.javascript.ScriptExecutionReceiver \
  --include-stopped-packages \
  --es file_path $D/t.js --es function_name device_brief \
  --es params_file_path $D/p.json --es result_file_path $D/r.json \
  --ez temp_file false --ez temp_params_file false
sleep 8 && cat $D/r.json
```

## 版本

- 0.1.0 — `device_brief` / `net_probe` 两个工具；Android shell 与 proot 双环境兜底。
