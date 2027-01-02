import { Component, type ReactNode } from "react";
import { Recovery } from "./Recovery";
import { describeError, journal } from "../modules/diagnostics/journal";

type Props = {
  scope: string;
  title: string;
  children: ReactNode;
};

// Keep the sibling pane and its drafts mounted when a lazy module or an
// individual scene fails. Only an explicit user action reloads the page.
export class WorkspaceBoundary extends Component<Props> {
  state = { scope: this.props.scope, failed: false };

  static getDerivedStateFromProps(props: Props, state: { scope: string }) {
    return props.scope === state.scope ? null : { scope: props.scope, failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    journal.record("runtime.render", "error", describeError(error));
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Recovery
        title={this.props.title}
        message="可以先切换到其他内容。若重试仍失败，请保存尚未提交的修改，再重新加载工作台。"
        retryLabel="重试显示"
        retry={() => this.setState({ failed: false })}
      >
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          重新加载工作台
        </button>
      </Recovery>
    );
  }
}
