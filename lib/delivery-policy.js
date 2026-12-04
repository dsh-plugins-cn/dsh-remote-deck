/**
 * Remote Deck delivery policy (host half).
 *
 * Remote sessions get an agent-scoped system-prompt section so the model keeps
 * deliverables in the remote workspace and shares them through `present`
 * instead of copying them to the user's Windows machine "for convenience".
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
  '## 远程工作台交付约定',
  '',
  '当前会话是远程工作区：命令用 `bash`，文件读写已路由到远程机器。',
  '',
  '- 交付物默认写到远程工作区（仓库内 `交付包/` 或用户指定的远程目录），再用 `present` 声明交付；用户从 DSH 结果页/侧栏的下载按钮取回。',
  '- 不要为了“方便”把产物复制到用户 Windows 本机（例如 `G:\\down`）。只有用户明确要求“放到本机 / 放到 G:\\down / 发到我的 Windows”时才用 `pwsh` 落盘，并在答复里说明这是用户要求的本机副本。',
  '- 用户说“打包给我 / 发给我”时，默认含义是：在远程工作区打包 + `present` 结果页，不是复制到用户电脑。',
  '- 读取用户本机输入资料（例如 `G:\\down` 里的文档）是允许的；上面限制的是“把产物写到本机”。',
  '- 主交付物不要只放在 `/tmp`；远程工作区里必须有持久副本。',
].join('\n')

/** Whether the policy is enabled; only the exact value `0` turns it off. */
export function deliveryPolicyEnabled(env = process.env) {
  return env?.DSH_REMOTE_DECK_DELIVERY_POLICY !== '0'
}

/** A session is remote when routing resolved its working directory to a host. */
export function isRemoteDeliverySession(target) {
  return target !== null && target !== undefined
}
