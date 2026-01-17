import React from 'react';

const Board = () => {
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = [8, 7, 6, 5, 4, 3, 2, 1];

  const renderSquare = (file, rank, index) => {
    const isLight = (files.indexOf(file) + rank) % 2 === 1;
    return (
      <div
        key={`${file}${rank}`}
        className={`w-12 h-12 md:w-16 md:h-16 flex items-center justify-center
          ${isLight ? 'bg-amber-100' : 'bg-amber-700'}
          hover:opacity-80 cursor-pointer transition-opacity`}
      >
        {/* Piece will be rendered here */}
      </div>
    );
  };

  return (
    <div className="flex flex-col items-center">
      <div className="grid grid-cols-8 border-4 border-amber-900 shadow-lg">
        {ranks.map((rank) =>
          files.map((file, index) => renderSquare(file, rank, index))
        )}
      </div>
    </div>
  );
};

export default Board;
