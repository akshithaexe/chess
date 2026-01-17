import React from 'react';

const GameInfo = () => {
  return (
    <div className="flex flex-col gap-4 p-4 bg-gray-800 rounded-lg text-white min-w-[280px]">
      {/* Timer Section */}
      <div className="flex flex-col gap-2">
        <h3 className="text-lg font-semibold">Timer</h3>
        <div className="flex justify-between">
          <div className="text-center">
            <p className="text-sm text-gray-400">White</p>
            <p className="text-2xl font-mono">10:00</p>
          </div>
          <div className="text-center">
            <p className="text-sm text-gray-400">Black</p>
            <p className="text-2xl font-mono">10:00</p>
          </div>
        </div>
      </div>

      {/* Captured Pieces Section */}
      <div className="flex flex-col gap-2">
        <h3 className="text-lg font-semibold">Captured Pieces</h3>
        <div className="flex flex-col gap-1">
          <div className="flex gap-1">
            <span className="text-sm text-gray-400">White:</span>
            <span>-</span>
          </div>
          <div className="flex gap-1">
            <span className="text-sm text-gray-400">Black:</span>
            <span>-</span>
          </div>
        </div>
      </div>

      {/* Move History Section */}
      <div className="flex flex-col gap-2 flex-1">
        <h3 className="text-lg font-semibold">Move History</h3>
        <div className="bg-gray-900 rounded p-2 max-h-48 overflow-y-auto">
          <p className="text-gray-500 text-sm">No moves yet</p>
        </div>
      </div>
    </div>
  );
};

export default GameInfo;
