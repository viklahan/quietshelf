import React from 'react';

/** Lets a file be dropped on a button that also opens the file picker. */
export function useFileDrop(onFile: (file: File) => void) {
  const [over, setOver] = React.useState(false);
  return {
    over,
    drop: {
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onFile(file);
      },
    },
  };
}
