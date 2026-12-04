const path = require('path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

const PROTO = process.env.PROTO_PATH || path.resolve(__dirname, '../../../contracts/proto/telemetrie.proto');
const def = protoLoader.loadSync(PROTO, { keepCase: true, longs: Number, enums: String, defaults: true });
const { Telemetrie } = grpc.loadPackageDefinition(def).smarthealthcare.telemetrie;

module.exports = { grpc, Telemetrie };
