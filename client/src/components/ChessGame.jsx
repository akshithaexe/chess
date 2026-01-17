import React from 'react';
import Board from './Board';
import GameInfo from './GameInfo';

const ChessGame = () => {
  return (
    <div className="flex flex-col lg:flex-row gap-6 p-6">
      <Board />
      <GameInfo />
    </div>
  );
};

export default ChessGame;
