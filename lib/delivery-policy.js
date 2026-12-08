/**
 * Remote Deck delivery policy (host half).
 *
 * Remote sessions get an agent-scoped system-prompt section so the model keeps
 * deliverables in the remote workspace and shares them through `present`
 * instead of copying them to the user's Windows machine "for convenience".
 *
 * "Deliverables" here means downloadable artifacts only; where deliverables and
 * documents are stored is defined by the current workspace's own AGENTS.md,
 * skills and user instructions. This policy is a fallback and must not override
 * more specific local rules.
 *
 * The section is registered per agent (see index.js), so local Windows sessions
 * are not affected. Disable with `DSH_REMOTE_DECK_DELIVERY_POLICY=0`.
 */

/** Unique prompt-section name; a second registration in the same scope throws. */
export const DELIVERY_POLICY_SECTION_NAME = 'remote-deck:delivery-policy'

/** Places the policy just before the harness source/environment suffix (10000). */
export const DELIVERY_POLICY_SECTION_ORDER = 9500

/** Model-facing policy text for remote sessions. */
export const DELIVERY_POLICY_TEXT = [
  '## 远程工作台交付约定（兜底）',
  '',
  '当前会话是远程工作区：命令用 `bash`，文件读写已路由到远程机器。',
  '',
  '- 需要交给用户的文件（zip、图片、Office、PDF、安装包等）用 `present` 出结果卡，由用户从 DSH 结果页/侧栏下载；主文件不要只放在 `/tmp`，远程工作区里要有持久副本。',
  '- 交付物与文档的落盘位置、命名和汇报方式，遵循当前工作区或仓库的 `AGENTS.md`、skills 以及用户指令；本约定只是本地规则缺失时的兜底，不覆盖更具体的本地规则。',
  '- 不要把产物默认复制到用户本机（如 Windows 盘符路径）以图方便；只有用户明确要求本机副本（例如指定本机目录）时才落本机，并在答复里说明这是用户要求的本机副本。',
  '- 用户说“打包给我 / 发给我”时，默认含义是：在远程工作区打包 + `present` 结果页，不是复制到用户电脑。',
  '- 读取用户本机输入资料是允许的；上面限制的是“把产物写到本机”。',
].join('\n')

/** Whether the policy is enabled; only the exact value `0` turns it off. */
export function deliveryPolicyEnabled(env = process.env) {
  return env?.DSH_REMOTE_DECK_DELIVERY_POLICY !== '0'
}

/** A session is remote when routing resolved its working directory to a host. */
export function isRemoteDeliverySession(target) {
  return target !== null && target !== undefined
}
