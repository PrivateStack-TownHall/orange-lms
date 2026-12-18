"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class ReminderDelivery extends Model {}

  ReminderDelivery.init({
    key: { type: DataTypes.STRING, primaryKey: true, allowNull: false },
  }, { sequelize, modelName: "ReminderDelivery", tableName: "ReminderDeliveries" });

  return ReminderDelivery;
};
