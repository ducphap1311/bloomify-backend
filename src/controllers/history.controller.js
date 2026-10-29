// libs
import { StatusCodes } from "http-status-codes";
// services
import * as historyService from "../services/history.service.js";

export const recordPlay = async (req, res) => {
  await historyService.recordPlay(req.user.sub, req.body);

  res.sendStatus(StatusCodes.NO_CONTENT);
};

export const getHistory = async (req, res) => {
  const { page, limit, q } = req.query;

  const history = await historyService.getHistory(req.user.sub, {
    page,
    limit,
    q,
  });

  res.status(StatusCodes.OK).json(history);
};

export const clearHistory = async (req, res) => {
  await historyService.clearHistory(req.user.sub);

  res.sendStatus(StatusCodes.NO_CONTENT);
};
