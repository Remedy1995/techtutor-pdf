import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";

export class LocalObjectStorage {
  constructor(root = process.env.LOCAL_STORAGE_PATH || "data/objects") {
    this.root = path.resolve(root);
    this.type = "local";
  }

  resolveKey(key) {
    const normalized = path.posix.normalize(`/${key}`).slice(1);
    if (normalized.startsWith("../")) throw new Error("Invalid storage key.");
    return path.join(this.root, normalized);
  }

  async put(key, body) {
    const target = this.resolveKey(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
    return { key };
  }

  async get(key) {
    try {
      return await readFile(this.resolveKey(key));
    } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
    }
  }

  async deletePrefix(prefix) {
    const target = this.resolveKey(prefix);
    await rm(target, { recursive: true, force: true });
  }
}

export class S3ObjectStorage {
  constructor(environment = process.env) {
    this.bucket = environment.S3_BUCKET;
    this.type = "s3";
    this.client = new S3Client({
      region: environment.S3_REGION || "us-east-1",
      endpoint: environment.S3_ENDPOINT || undefined,
      forcePathStyle: environment.S3_FORCE_PATH_STYLE === "true"
    });
  }

  async put(key, body, contentType = "application/octet-stream") {
    await this.client.send(new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: body,
      ContentType: contentType
    }));
    return { key };
  }

  async get(key) {
    try {
      const response = await this.client.send(new GetObjectCommand({
        Bucket: this.bucket,
        Key: key
      }));
      return Buffer.from(await response.Body.transformToByteArray());
    } catch (error) {
      if (error.name === "NoSuchKey" || error.$metadata?.httpStatusCode === 404) return null;
      throw error;
    }
  }

  async deletePrefix(prefix) {
    let continuationToken;
    do {
      const listed = await this.client.send(new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken
      }));
      const objects = (listed.Contents || []).map((item) => ({ Key: item.Key }));
      if (objects.length) {
        await this.client.send(new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: objects, Quiet: true }
        }));
      }
      continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (continuationToken);
  }
}

export function createObjectStorage(environment = process.env) {
  return environment.STORAGE_DRIVER === "s3"
    ? new S3ObjectStorage(environment)
    : new LocalObjectStorage(environment.LOCAL_STORAGE_PATH);
}

export const objectStorage = createObjectStorage();
