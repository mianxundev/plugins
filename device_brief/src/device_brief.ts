/*
METADATA
{
    "name": "device_brief",
    "version": "0.1.0",
    "display_name": {
        "zh": "设备速览",
        "en": "Device Brief"
    },
    "description": {
        "zh": "一键获取设备与网络状态快照：机型、电量、内存、存储、出口 IP、前台应用、域名连通性。排查网络与代理问题时最省事的一步。",
        "en": "One-shot device & network snapshot: model, battery, memory, storage, egress IP, foreground app and per-host connectivity."
    },
    "author": "mianxundev",
    "category": "Utility",
    "tools": [
        {
            "name": "device_brief",
            "description": "获取设备状态快照：机型、系统版本、电量、内存、存储、网络类型、出口 IP、当前前台应用。",
            "parameters": []
        },
        {
            "name": "net_probe",
            "description": "网络诊断：出口 IP 与所属地区、DNS 配置、指定域名的 HTTPS 连通性。默认探测 GitHub / Google / 百度。",
            "parameters": [
                {
                    "name": "hosts",
                    "description": "要探测的域名，英文逗号分隔。留空使用默认列表。",
                    "type": "string",
                    "required": false
                }
            ]
        }
    ]
}
*/

/// <reference path="../../types/index.d.ts" />

const DeviceBriefScript = (function () {
    /** 统一处理成功/失败返回 */
    async function wrap(func: (params: any) => Promise<any>, params: any) {
        try {
            const result = await func(params);
            complete(result);
        } catch (error) {
            complete({ success: false, message: `执行失败: ${error && error.message ? error.message : error}` });
        }
    }

    /** 网络通道：走 app 上下文（hiddenExec），这样才受应用自己的代理设置影响 */
    async function sh(cmd: string, timeoutMs: number): Promise<string> {
        try {
            const r: any = await Tools.System.terminal.hiddenExec(cmd, { timeoutMs: timeoutMs });
            const out = r && typeof r.output === 'string' ? r.output : '';
            return out.replace(/\s+$/, '');
        } catch (e) {
            return '';
        }
    }

    /**
     * 系统查询通道：优先走 Shizuku / root（System.shell），能拿到 dumpsys / getprop；
     * 没有 Shizuku 时自动回落到隐藏终端，不报错。
     */
    async function shSys(cmd: string, timeoutMs: number): Promise<string> {
        try {
            const r: any = await Tools.System.shell(cmd);
            const out = r && typeof r.output === 'string' ? r.output.replace(/\s+$/, '') : '';
            if (out) return out;
        } catch (e) {
            // 没有 root / Shizuku 权限，走下面的回落
        }
        return await sh(cmd, timeoutMs);
    }

    /** 同时适配 Android shell 与 Ubuntu proot 的 curl 探测前缀（注意：不能用子 shell，变量会丢） */
    const CURL = 'CURL=curl; command -v curl >/dev/null 2>&1 || CURL=/system/bin/curl; ';

    /** 人类可读的字节数转换（输入形如 "3.2 GB" 则原样返回） */
    function tidy(v: any): string {
        if (v === undefined || v === null || v === '') return '未知';
        return String(v);
    }

    async function device_brief(): Promise<any> {
        const lines: string[] = [];
        let info: any = null;
        try {
            info = await Tools.System.getDeviceInfo();
        } catch (e) {
            info = null;
        }

        if (info) {
            lines.push('【设备】');
            lines.push(`  型号      ${tidy(info.manufacturer)} ${tidy(info.model)}`);
            lines.push(`  系统      Android ${tidy(info.androidVersion)} (SDK ${tidy(info.sdkVersion)})`);
            lines.push(`  屏幕      ${tidy(info.screenResolution)} @ ${tidy(info.screenDensity)}dpi`);
            lines.push(`  内存      可用 ${tidy(info.availableMemory)} / 共 ${tidy(info.totalMemory)}`);
            lines.push(`  存储      可用 ${tidy(info.availableStorage)} / 共 ${tidy(info.totalStorage)}`);
            const charging = info.batteryCharging ? '（充电中）' : '';
            lines.push(`  电量      ${tidy(info.batteryLevel)}%${charging}`);
            lines.push(`  网络类型  ${tidy(info.networkType)}`);
        } else {
            lines.push('【设备】getDeviceInfo 调用失败，改用 shell 兜底');
        }

        // 出口 IP
        lines.push('');
        lines.push('【出口 IP】');
        const ipRaw = await sh(CURL + '$CURL -s -m 8 https://ipinfo.io/json', 12000);
        let ipText = '';
        if (ipRaw && ipRaw.trim().charAt(0) === '{') {
            try {
                const j = JSON.parse(ipRaw);
                ipText = `${tidy(j.ip)}  ${tidy(j.city)} ${tidy(j.region)} ${tidy(j.country)}  ${tidy(j.org)}`;
            } catch (e) {
                ipText = ipRaw.substring(0, 160);
            }
        } else {
            ipText = ipRaw ? ipRaw.substring(0, 160) : '查询失败（curl 不可用或网络不通）';
        }
        lines.push('  ' + ipText);

        // 前台应用（优先 Shizuku 通道，proot 下退回 activity 查询）
        let fg = await shSys("dumpsys window 2>/dev/null | grep -m1 'mCurrentFocus'", 10000);
        if (!fg) {
            fg = await shSys("dumpsys activity activities 2>/dev/null | grep -m1 'mResumedActivity'", 10000);
        }
        if (fg) {
            lines.push('');
            lines.push('【前台应用】');
            lines.push('  ' + fg.trim());
        }

        return {
            success: true,
            message: lines.join('\n'),
            data: {
                model: info ? String(info.model) : '',
                androidVersion: info ? String(info.androidVersion) : '',
                batteryLevel: info ? info.batteryLevel : -1,
                memoryAvailable: info ? String(info.availableMemory) : '',
                storageAvailable: info ? String(info.availableStorage) : '',
                networkType: info ? String(info.networkType) : '',
                egressIp: ipText,
                foregroundApp: fg ? fg.trim() : ''
            }
        };
    }

    async function net_probe(params: any): Promise<any> {
        const raw = params && params.hosts ? String(params.hosts) : '';
        let hosts = raw
            .split(',')
            .map(function (s) { return s.trim().replace(/^https?:\/\//, ''); })
            .filter(function (s) { return s.length > 0; });
        if (hosts.length === 0) {
            hosts = ['api.github.com', 'github.com', 'www.google.com', 'www.baidu.com'];
        }
        if (hosts.length > 12) hosts = hosts.slice(0, 12);

        const lines: string[] = [];

        // 1) 出口 IP
        const ipRaw = await sh(CURL + '$CURL -s -m 8 https://ipinfo.io/json', 12000);
        let egress = '查询失败';
        if (ipRaw && ipRaw.trim().charAt(0) === '{') {
            try {
                const j = JSON.parse(ipRaw);
                egress = `${tidy(j.ip)}  ${tidy(j.city)} ${tidy(j.country)}  ${tidy(j.org)}`;
            } catch (e) {
                egress = ipRaw.substring(0, 160);
            }
        } else if (ipRaw) {
            egress = ipRaw.substring(0, 160);
        }
        lines.push('【出口 IP】');
        lines.push('  ' + egress);
        lines.push('');

        // 2) DNS：getprop（旧版 Android）→ dumpsys connectivity（Android 10+）→ resolv.conf（proot）
        let dns = await shSys("getprop 2>/dev/null | grep -E '^\\[net\\.dns[0-9]+\\]'", 8000);
        if (!dns) {
            dns = await shSys("dumpsys connectivity 2>/dev/null | grep -o 'DnsAddresses: \\[[^]]*\\]' | sort -u | head -6", 10000);
        }
        if (!dns) {
            dns = await sh("grep -E '^nameserver' /etc/resolv.conf 2>/dev/null", 6000);
        }
        lines.push('【DNS 配置】');
        if (dns) {
            lines.push(dns.split('\n').map(function (l) { return '  ' + l.trim(); }).join('\n'));
        } else {
            lines.push('  读取不到 DNS 配置，跳过');
        }
        lines.push('');

        // 3) 连通性
        lines.push('【连通性】');
        const rows: any[] = [];
        for (let i = 0; i < hosts.length; i++) {
            const h = hosts[i];
            const r = await sh(
                CURL + '$CURL -s -m 6 -o /dev/null -w "%{http_code}|%{time_namelookup}|%{time_appconnect}|%{time_total}" https://' + h,
                12000
            );
            const parts = (r || '').split('|');
            const code = parts[0] || '000';
            const dnsMs = parts[1] ? Math.round(parseFloat(parts[1]) * 1000) : -1;
            const tlsMs = parts[2] ? Math.round(parseFloat(parts[2]) * 1000) : -1;
            const totalMs = parts[3] ? Math.round(parseFloat(parts[3]) * 1000) : -1;
            let verdict = '异常';
            if (code !== '000' && code !== '') {
                verdict = tlsMs >= 0 ? '正常' : '可达（TLS 未完成）';
            }
            rows.push({ host: h, code: code, dnsMs: dnsMs, tlsMs: tlsMs, totalMs: totalMs, verdict: verdict });
            let line = `  ${verdict === '正常' ? '✅' : '❌'} ${h}  HTTP ${code}`;
            if (dnsMs >= 0) line += `  DNS ${dnsMs}ms`;
            if (tlsMs >= 0) line += `  TLS ${tlsMs}ms`;
            if (totalMs >= 0) line += `  总 ${totalMs}ms`;
            lines.push(line);
        }

        const okCount = rows.filter(function (r) { return r.verdict === '正常'; }).length;
        lines.push('');
        lines.push(`结论：${okCount} / ${rows.length} 个目标正常`);

        return {
            success: true,
            message: lines.join('\n'),
            data: { egressIp: egress, dns: dns ? dns.trim() : '', results: rows, okCount: okCount, total: rows.length }
        };
    }

    return {
        device_brief: function (params: any) { return wrap(device_brief, params); },
        net_probe: function (params: any) { return wrap(net_probe, params); }
    };
})();

exports.device_brief = DeviceBriefScript.device_brief;
exports.net_probe = DeviceBriefScript.net_probe;
