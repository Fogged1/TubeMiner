import { Loader2, Sparkles, Undo2 } from 'lucide-react';

interface AiIdeaButtonProps {
  loading?: boolean;
  disabled?: boolean;
  label?: string;
  title?: string;
  onClick: () => void;
  canRevert?: boolean;
  onRevert?: () => void;
  revertTitle?: string;
}

export function AiIdeaButton({
  loading = false,
  disabled = false,
  label = 'Generate Idea',
  title = 'Generate a fresh AI variation using your current inputs',
  onClick,
  canRevert = false,
  onRevert,
  revertTitle = 'Revert to the previous version (1 step back)',
}: AiIdeaButtonProps) {
  return (
    <div className="inline-flex items-center gap-1 shrink-0">
      {canRevert && onRevert && (
        <button
          type="button"
          disabled={loading}
          onClick={onRevert}
          title={revertTitle}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#E2E2E8] hover:bg-[#FEF2F2] hover:border-[#FCA5A5] hover:text-[#B91C1C] disabled:opacity-45 text-[11px] font-medium text-[#52525B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Undo2 className="w-3 h-3" />
          <span>Revert</span>
        </button>
      )}
      <button
        type="button"
        disabled={loading || disabled}
        onClick={onClick}
        title={title}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F4F4F7] border border-[#E2E2E8] hover:bg-[#FFF7ED] hover:border-[#F58216]/60 hover:text-[#C25E00] disabled:opacity-45 text-[11px] font-medium text-[#52525B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {loading ? (
          <Loader2 className="w-3 h-3 animate-spin text-[#E57A17]" />
        ) : (
          <Sparkles className="w-3 h-3 text-[#E57A17]" />
        )}
        <span>{loading ? 'Thinking...' : label}</span>
      </button>
    </div>
  );
}
