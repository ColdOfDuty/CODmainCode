# ColdOfDuty 组员操作指南 v1.0

**每天开工前看自己的 Issue，完成一项就推送代码并更新看板。** 本轮建议每人用一个分支完成自己的 4 个 Issue，最后提交一个 Pull Request（PR，代码合并请求）。组长负责审核、联调和合并。

[项目仓库](https://github.com/ColdOfDuty/CODmainCode) · [项目看板入口](https://github.com/ColdOfDuty/CODmainCode/projects) · [分给我的 Issue](https://github.com/ColdOfDuty/CODmainCode/issues?q=is%3Aissue%20is%3Aopen%20assignee%3A%40me) · [启动手册](../06-本地启动与联调手册.md)

## 找到自己的任务

打开仓库 → **Projects** → 小组看板 → **我的任务**。找不到该视图时，在看板过滤框输入 `assignee:@me`。点开卡片，看清任务范围、验收条件和截止时间。按 01 到 04 的顺序做，开始哪一项就把哪一项拖到 **In Progress**。

| 任务 | 具体要求 | 本轮开发分支 |
|---|---|---|
| SIM-01～04 | [组员 1 · 弱网回放](01-弱网回放.md) | `feat/weak-network-replay` |
| WEB-01～04 | [组员 2 · 门店复核](02-门店复核.md) | `feat/receipt-evidence` |
| PDF-01～04 | [组员 3 · 中文报告](03-追溯报告.md) | `feat/trace-pdf` |

> `SIM-01` 是组内任务名，`#12` 是 GitHub 自动分配的 Issue 编号。下文的编号均为示例，提交时换成自己卡片标题旁的实际编号。里程碑、优先级和迭代由组长维护。

## 第一次开发，建好自己的分支

已有本地仓库就直接在仓库根目录打开终端。还没下载代码的同学，先在准备存放项目的文件夹里运行下面两行。

```powershell
git clone https://github.com/ColdOfDuty/CODmainCode.git
cd CODmainCode
```

先执行 `git status`。如果还有未提交的修改，先保留并联系组长确认，避免覆盖。工作区干净后同步主分支。

```powershell
git switch main
git pull --ff-only origin main
```

**下面三行只执行自己对应的一行，且只执行一次。**

```powershell
git switch -c feat/weak-network-replay  # 组员 1
git switch -c feat/receipt-evidence     # 组员 2
git switch -c feat/trace-pdf            # 组员 3
```

以后每天先用 `git branch --show-current` 确认分支。若不在自己的分支，工作区干净时用 `git switch 分支名` 切回去。不要在 `main` 上直接开发或推送。

## 每完成一个 Issue，做这三件事

### ① 按任务单自测

在仓库根目录运行自己对应的命令。首次安装和完整联调步骤见[启动手册](../06-本地启动与联调手册.md)。

| 任务 | 检查命令 | 提交什么证据 |
|---|---|---|
| SIM | 首次运行 `npm.cmd --prefix simulator ci`，之后运行 `npm.cmd --prefix simulator test` | 样本总数、唯一数、重复数和测试结果 |
| WEB | 首次运行 `npm.cmd --prefix frontend ci`，之后运行 `npm.cmd --prefix frontend run lint` 和 `npm.cmd --prefix frontend run build` | 操作截图或短录屏，标注真实接口或测试样例 |
| PDF | 写好测试后运行 `mvn -f backend/pom.xml -ntp "-Dtest=TracePdfTest" test` | 脱敏 PDF 样例、中文及分页检查结果 |

### ② 提交并推送到个人分支

以下以组员 1 为例。先用 `git status` 看改了哪些文件，再把路径、说明和编号换成自己的。只添加本次任务相关文件。

```powershell
git status
git add simulator/replay.js simulator/replay.test.js
git diff --cached
git commit -m "feat(simulator): 生成历史遥测样本 #12"
git push -u origin HEAD
```

第一次推送成功后，后续提交用 `git push` 即可。提交前检查有没有混入密码、密钥、日志、依赖目录或构建产物。

### ③ 更新看板

在 Issue 下勾选已完成的验收项，贴上提交链接和测试结果，把卡片移到 **In Review**。前一项已提交且不影响下一项时，可以继续在同一分支做下一项。不要自行关闭 Issue。

| 遇到的情况 | 你要做的事 |
|---|---|
| 卡住了 | 移到 **Blocked**，在 Issue 下 @组长，说明复现步骤、实际报错、已尝试的方法和需要的帮助 |
| 组长要求修改 | 移回 **In Progress**，在原分支修复、测试并推送，再移回 **In Review** |
| 进入 **Testing** | 组长正在联调，按需协助复现 |
| 通过验收 | 组长合并并确认 **Done** |

## 4. 四项完成后，提一个 PR

推送最后一次提交，进入仓库 → **Pull requests** → **New pull request**。选 `base: main`，`compare` 选自己的分支。检查 **Files changed**，确认没有其他人的改动，再点 **Create pull request**，在 **Reviewers** 里选择组长。

标题示例为 `feat(simulator): 完成弱网回放与自动化测试`。正文可复制下面的模板，将编号替换成自己的 Issue 编号。只给已全部完成的任务写 `Closes`，部分完成的用 `Refs`。

```markdown
## 关联任务
Closes #12
Closes #13
Closes #14
Closes #15

## 本次完成
- 

## 组长如何验证
1. 运行命令或操作步骤
2. 预期结果
3. 实际结果及截图、样例或测试输出

## 尚未验证或需要协助
- 
```

**提交 PR 后不要自行合并。** 收到修改意见时，在原分支继续提交并推送，原 PR 会自动更新。回复组长说明改了什么、怎样复测，无需重建 PR。

遇到权限不足、合并冲突或推送被拒绝时，保留现场并联系组长。不要强制推送或清空本地修改。
