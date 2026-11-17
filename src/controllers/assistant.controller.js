// libs
import { StatusCodes } from "http-status-codes";
// services
import * as assistantService from "../services/assistant.service.js";

export const ask = async (req, res) => {
  const reply = await assistantService.ask(req.body.question);

  res.status(StatusCodes.OK).json(reply);
};
