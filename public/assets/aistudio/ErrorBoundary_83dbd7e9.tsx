import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'ເກີດຂໍ້ຜິດພາດໃນລະບົບ' };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    let displayMsg = this.state.message;
    try {
      const parsed = JSON.parse(this.state.message);
      if (parsed && parsed.error) {
        displayMsg = `${parsed.error} (${parsed.operationType || ''} ${parsed.path || ''})`;
      }
    } catch {
      // keep raw message
    }

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mb-4">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 mb-2">ເກີດຂໍ້ຜິດພາດໃນການເຮັດວຽກ</h2>
          <p className="text-sm text-slate-600 mb-4 break-words">{displayMsg}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            ໂຫຼດໜ້າໃໝ່
          </button>
        </div>
      </div>
    );
  }
}
