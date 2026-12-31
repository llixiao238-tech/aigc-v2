package com.aigc.platform.workshop;

import lombok.Data;

import java.util.List;
import java.util.Map;

/**
 * 声明式 Flow 画布 CLI / 外部 Agent 批量操作、节点直跑与剪辑台组装 DTO
 */
public final class WorkspaceWorkflowCliDtos {

    private WorkspaceWorkflowCliDtos() {}

    @Data
    public static class WorkflowOpsRequest {
        /** 可选：CAS 乐观锁期望版本号，不匹配时返回 409 CONFLICT */
        private Long expectedVersion;
        /** 可选：强制覆盖（忽略版本号校验，默认 false） */
        private Boolean force;
        /** 可选：自动快照标签 */
        private String snapshotLabel;
        /** 可选：是否创建自动快照（默认仅在显式传 snapshotLabel 或含结构性变更时创建，防爆仓） */
        private Boolean createSnapshot;
        /** 可选：写入后是否通知前端画布柔缓跟镜（默认 true） */
        private Boolean focus;
        /** 原子操作列表（7 原语：upsert_group / upsert_node / delete_nodes / set_edges / attach_asset / auto_layout / focus_hint） */
        private List<Map<String, Object>> ops;
    }

    @Data
    public static class RunNodesRequest {
        /** 目标节点/分组列表，支持 #N / gN / key / 真实 id */
        private List<String> targets;
        /** 可选：运行指定分组下的全部可运行工具节点（支持 gN / key / groupId） */
        private String groupId;
        /** true = 仅试算积分与前置依赖校验不扣费；false = 真实提交生成任务 */
        private Boolean dryRun;
        /** 可选：显式跳过个人默认激活技能 */
        private Boolean skipDefaultSkills;
        /** 可选：本轮静音个性化注入 */
        private Boolean personalizationMuted;
    }

    @Data
    public static class BuildTimelineRequest {
        /** 剪辑工程标题 */
        private String title;
        /** 按序加入轨道的节点列表（自动分轨：视频/图入主视频轨，音频入配音轨），支持 #N / gN / key / id */
        private List<String> targets;
        /** 可选：按分组顺序收集已出片/出图/配音节点 */
        private String groupId;
        /** 可选：显式指定并入配音轨的音频节点列表 */
        private List<String> audioTargets;
        /** 可选：画幅比例（如 16:9 / 9:16），缺省沿用项目设置 */
        private String aspectRatio;
        /** 可选：帧率（默认 24） */
        private Integer fps;
    }
}
