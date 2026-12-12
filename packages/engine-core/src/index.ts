export * from './types.js';
export * from './paths.js';

export { getDb, closeDb } from './db/connection.js';
export { runMigrations } from './db/migrate.js';

export { createClientsRepo } from './db/repositories/clientsRepo.js';
export type { ClientsRepo, CreateClientInput, UpdateClientInput } from './db/repositories/clientsRepo.js';

export { createBackupSetsRepo } from './db/repositories/backupSetsRepo.js';
export type { BackupSetsRepo, CreateBackupSetInput, UpdateBackupSetInput } from './db/repositories/backupSetsRepo.js';

export { createTransportsRepo } from './db/repositories/transportsRepo.js';
export type {
  TransportsRepo,
  CreateSftpTransportInput,
  CreateSshTransportInput,
  UpdateTransportInput,
} from './db/repositories/transportsRepo.js';

export { createDatabaseConnectionsRepo } from './db/repositories/databaseConnectionsRepo.js';
export type {
  DatabaseConnectionsRepo,
  CreateDatabaseConnectionInput,
  UpdateDatabaseConnectionInput,
} from './db/repositories/databaseConnectionsRepo.js';

export { createTasksRepo } from './db/repositories/tasksRepo.js';
export type {
  TasksRepo,
  CreateFetchExistingTaskInput,
  CreateRemoteDumpTaskInput,
  CreateDirectDumpTaskInput,
  SetScheduleInput,
  UpdateTaskInput,
} from './db/repositories/tasksRepo.js';

export { createRunsRepo } from './db/repositories/runsRepo.js';
export type { RunsRepo, CreateRunInput, SuccessfulFileSignature, ListBackupsOptions } from './db/repositories/runsRepo.js';

export { createRetentionDeletionsRepo } from './db/repositories/retentionDeletionsRepo.js';
export type { RetentionDeletionsRepo, CreateRetentionDeletionInput } from './db/repositories/retentionDeletionsRepo.js';

export { createKnownHostsRepo } from './db/repositories/knownHostsRepo.js';
export type { KnownHostsRepo } from './db/repositories/knownHostsRepo.js';

export { createLogEventsRepo } from './db/repositories/logEventsRepo.js';
export type { LogEventsRepo, LogEvent, LogEventLevel, ListLogEventsOptions } from './db/repositories/logEventsRepo.js';

export { createSettingsRepo } from './db/repositories/settingsRepo.js';
export type { SettingsRepo } from './db/repositories/settingsRepo.js';

export type { SecretStore } from './secrets/types.js';
export { MachineDpapiSecretStore } from './secrets/machineDpapiStore.js';

export * from './transports/types.js';
export { createSftpAdapter, createSftpAdapterFromTransport } from './transports/sftpAdapter.js';
export { createSshAdapter, createSshAdapterFromTransport } from './transports/sshAdapter.js';
export { createFtpAdapter, createFtpAdapterFromTransport } from './transports/ftpAdapter.js';
export { buildHostVerifier } from './transports/hostKeyVerification.js';
export { resolveOutputPathTemplate } from './transports/outputPathTemplate.js';
export { copyPrivateKeyIntoAppStorage } from './transports/copyPrivateKey.js';
export { hardenKeyFileAcl, hardenKeyFileAclSync, hardenAllKeyFilesIn, hardenExistingKeyStore } from './transports/keyFilePermissions.js';
export type { HardenAllKeyFilesResult } from './transports/keyFilePermissions.js';

export * from './databaseConnections/types.js';
export { createPostgresDumpClient } from './databaseConnections/postgresDumpClient.js';
export { createMysqlDumpClient } from './databaseConnections/mysqlDumpClient.js';
export { createMariaDbDumpClient } from './databaseConnections/mariaDbDumpClient.js';
export { createPostgresConnectionTester } from './databaseConnections/postgresConnectionTester.js';
export { createMysqlConnectionTester } from './databaseConnections/mysqlConnectionTester.js';
export { testDatabaseConnection } from './databaseConnections/testDatabaseConnection.js';
export { createPostgresToolRegistry, extractMajorVersion } from './databaseConnections/postgresToolRegistry.js';
export type { PostgresToolRegistry, PostgresToolPaths } from './databaseConnections/postgresToolRegistry.js';
export { createMysqlToolRegistry, extractMysqlMajorMinorVersion } from './databaseConnections/mysqlToolRegistry.js';
export type { MysqlToolRegistry, MysqlToolPaths } from './databaseConnections/mysqlToolRegistry.js';
export { createMariaDbToolRegistry, extractMariaDbMajorMinorVersion } from './databaseConnections/mariaDbToolRegistry.js';
export type { MariaDbToolRegistry, MariaDbToolPaths } from './databaseConnections/mariaDbToolRegistry.js';
export { testDirectDumpCompatibility } from './databaseConnections/testDirectDumpCompatibility.js';
export type { DirectDumpCompatibilityResult, ToolCompatibility } from './databaseConnections/testDirectDumpCompatibility.js';
export { downloadTool } from './databaseConnections/downloadTool.js';
export type { DownloadableEngine, DownloadToolInput } from './databaseConnections/downloadTool.js';
export { detectInstalledDbTools } from './databaseConnections/detectInstalledTools.js';
export type { DetectedTool, DetectedToolKind } from './databaseConnections/detectInstalledTools.js';

export * from './strategies/types.js';
export { createFetchExistingExecutor } from './strategies/fetchExistingExecutor.js';
export { createRemoteDumpExecutor } from './strategies/remoteDumpExecutor.js';
export { createDirectDumpExecutor } from './strategies/directDumpExecutor.js';

export * from './validators/types.js';
export { createGenericValidator } from './validators/genericValidator.js';
export { createPostgresCustomValidator } from './validators/postgresCustomValidator.js';
export { createMysqlDumpValidator } from './validators/mysqlDumpValidator.js';

export { createRunLogger } from './logging/logger.js';
export type { RunLogger } from './logging/logger.js';
export { redactSecrets } from './logging/redact.js';

export { applyRetention, resolveRetentionPolicy } from './retention/applyRetention.js';
export type { RetentionPolicy, ApplyRetentionDeps } from './retention/applyRetention.js';

export { deleteBackupRun } from './retention/deleteBackupRun.js';
export type { DeleteBackupRunDeps } from './retention/deleteBackupRun.js';

export { isTaskDue } from './scheduler/isTaskDue.js';
export { nextScheduledRunAt } from './scheduler/nextOccurrence.js';
export type { ScheduleShape } from './scheduler/nextOccurrence.js';
export { runDueTasks } from './scheduler/runDueTasks.js';
export type { RunDueResult } from './scheduler/runDueTasks.js';
export { runSchedulerTick, SCHEDULER_HEARTBEAT_KEY } from './scheduler/runSchedulerTick.js';
export type { RunSchedulerTickDeps, SchedulerTickResult } from './scheduler/runSchedulerTick.js';
export {
  schedulerServiceStatus,
  restartSchedulerService,
  reinstallSchedulerService,
  SCHEDULER_SERVICE_NAME,
} from './scheduler/windowsService.js';
export type { WindowsServiceStatus } from './scheduler/windowsService.js';
export { buildTaskDefinitionXml } from './scheduler/taskDefinitionXml.js';
export type { TaskDefinitionInput } from './scheduler/taskDefinitionXml.js';
export {
  scheduledTaskNameForBackupTask,
  scheduledTaskDisplayName,
  installScheduledTask,
  uninstallScheduledTask,
  scheduledTaskStatus,
  listArkodeScheduledTaskNames,
} from './scheduler/windowsTaskScheduler.js';
export type { InstallScheduledTaskInput, ScheduledTaskStatus } from './scheduler/windowsTaskScheduler.js';

export { getDashboardStatus } from './status/getDashboardStatus.js';
export type { DashboardRow, GetDashboardStatusDeps } from './status/getDashboardStatus.js';

export { getSystemInfo } from './status/getSystemInfo.js';
export type { SystemInfo, ToolPathStatus } from './status/getSystemInfo.js';

export { getVaultStatus } from './status/getVaultStatus.js';
export type { VaultStatus } from './status/getVaultStatus.js';

// Encrypted credential vault (Tier 2) — master-password envelope encryption.
export {
  VAULT_FORMAT_VERSION,
  DEFAULT_SCRYPT_PARAMS,
  VaultCryptoError,
  deriveKek,
  generateSalt,
  generateDek,
  encryptBytes,
  decryptBytes,
  encryptString,
  decryptString,
  wrapDek,
  unwrapDek,
  buildVerifier,
  verifierMatches,
} from './vault/crypto.js';
export type { ScryptParams } from './vault/crypto.js';
export { createVaultMetaRepo } from './vault/vaultMetaRepo.js';
export type { VaultMetaRepo, VaultMetaRow } from './vault/vaultMetaRepo.js';
export {
  createVaultState,
  VaultLockedError,
  VaultNotInitializedError,
  VaultAlreadyInitializedError,
  WrongMasterPasswordError,
  VaultAutoUnlockUnavailableError,
} from './vault/vaultState.js';
export type { VaultState, VaultStateDeps } from './vault/vaultState.js';
export { createVaultAutoUnlock, currentUserDpapiProvider } from './vault/autoUnlock.js';
export type {
  VaultAutoUnlock,
  VaultAutoUnlockDeps,
  VaultAutoUnlockState,
  VaultAutoUnlockStatus,
  DpapiProvider,
} from './vault/autoUnlock.js';
export { createVaultSecretStore } from './vault/vaultSecretStore.js';
export type { VaultSecretStore } from './vault/vaultSecretStore.js';
export { createVaultCredentialsRepo } from './db/repositories/vaultCredentialsRepo.js';
export type {
  VaultCredentialsRepo,
  CreateVaultCredentialInput,
  UpdateVaultCredentialInput,
} from './db/repositories/vaultCredentialsRepo.js';
export {
  VAULT_CREDENTIAL_KINDS,
  linkTargetForKind,
} from './vault/types.js';
export type {
  VaultCredential,
  VaultCredentialKind,
  VaultCredentialSecret,
  OperationalSyncState,
} from './vault/types.js';
export {
  newCredentialSecretRef,
  normalizeCredentialSecret,
  writeCredentialSecret,
  readCredentialSecret,
} from './vault/credentialBlob.js';
export { createVaultUrlsRepo } from './db/repositories/vaultUrlsRepo.js';
export type {
  VaultUrlsRepo,
  CreateVaultUrlInput,
  UpdateVaultUrlInput,
} from './db/repositories/vaultUrlsRepo.js';
export { createVaultItemsRepo } from './db/repositories/vaultItemsRepo.js';
export type {
  VaultItemsRepo,
  CreateVaultItemInput,
  UpdateVaultItemInput,
} from './db/repositories/vaultItemsRepo.js';
export type {
  VaultUrl,
  VaultItem,
  VaultItemType,
  VaultItemMetadata,
  VaultProcessStep,
} from './vault/types.js';
export {
  applyOperationalCopy,
  syncOperationalCopy,
  resyncOperationalCopies,
} from './vault/syncOperationalCopy.js';
export { createVaultBackupTargetsRepo, vaultBackupTargetConfigRef } from './db/repositories/vaultBackupTargetsRepo.js';
export type {
  VaultBackupTargetsRepo,
  VaultBackupTarget,
  VaultBackupTargetKind,
  VaultBackupRun,
  CreateLocalDirTargetInput,
  CreateGoogleDriveTargetInput,
  UpdateVaultBackupTargetInput,
} from './db/repositories/vaultBackupTargetsRepo.js';
export {
  exportVaultBuffer,
  importVaultBuffer,
  inspectVaultBuffer,
  ArkvaultParseError,
  ARKVAULT_FORMAT_VERSION,
} from './vault/exportVault.js';
export type { VaultBackupDeps, ImportVaultResult } from './vault/exportVault.js';
export {
  runVaultBackup,
  runAllVaultBackups,
  runDueVaultBackups,
  isVaultBackupDue,
  VAULT_BACKUP_FRESH_MS,
} from './vault/runVaultBackup.js';
export type { RunVaultBackupDeps, RunAllVaultBackupsResult } from './vault/runVaultBackup.js';
export type {
  SyncOperationalCopyDeps,
  SyncOperationalCopyResult,
  SyncOperationalCopyOptions,
  ResyncResult,
} from './vault/syncOperationalCopy.js';

// --- Arkode Pocket (read-only mobile credential viewer) --------------------
// See docs/pocket.md. Deliberately its own small surface, independent of
// the vault/.arkvault crypto above — the Pocket DEK is not the vault DEK.
export { createPocketStateRepo } from './db/repositories/pocketStateRepo.js';
export type { PocketState, PocketStateRepo, PocketPublishAttempt } from './db/repositories/pocketStateRepo.js';
export { buildPocketSnapshotPayload } from './vault/pocket/pocketSnapshot.js';
export type { BuildPocketSnapshotDeps } from './vault/pocket/pocketSnapshot.js';
export { POCKET_DEK_SECRET_REF, hasPocketDek, getPocketDek, generatePocketDek, rotatePocketDek } from './vault/pocket/pocketDek.js';
export {
  POCKET_RCLONE_CONFIG_SECRET_REF,
  isPocketDriveConnected,
  getPocketDriveConfig,
  setPocketDriveToken,
  reusePocketDriveTokenFrom,
  disconnectPocketDrive,
} from './vault/pocket/pocketDriveAuth.js';
export { configurePocket, setPocketEnabled } from './vault/pocket/pocketSetup.js';
export type { PocketSetupDeps } from './vault/pocket/pocketSetup.js';
export { generatePocketPairingPayload, revokePocketDevice } from './vault/pocket/pocketPairing.js';
export type { PocketPairingDeps } from './vault/pocket/pocketPairing.js';
export { runPocketPublish } from './vault/pocket/runPocketPublish.js';
export type { RunPocketPublishDeps, PocketPublishResult, PocketPublishStatus, RcloneePocketOps } from './vault/pocket/runPocketPublish.js';
export { withPocketLock } from './vault/pocket/pocketPublishLock.js';

export { runBackupTask } from './orchestrator/runBackupTask.js';
export type { RunBackupTaskDeps, RunBackupTaskResult } from './orchestrator/runBackupTask.js';

export { makeProgressReporter, throttleProgressSink } from './progress/runProgress.js';
export type { ProgressSink, ReportProgress, ProgressUpdate } from './progress/runProgress.js';

export * from './config/types.js';
export { exportConfig, exportTask } from './config/exportConfig.js';
export type { ExportConfigDeps } from './config/exportConfig.js';
export { importConfig, importTaskBundle } from './config/importConfig.js';
export type { ImportConfigDeps, ImportConfigResult, ImportedClientResult, ImportedTaskBundleResult } from './config/importConfig.js';

// --- File backups (restic-backed), a domain parallel to the DB-backup one
// above -- deliberately its own tables/orchestrator/scheduler/retention, not
// sharing code with backup_tasks/backup_runs. See fileBackup/types.ts and
// CLAUDE.md's file-backup design notes for the full reasoning.
export * from './fileBackup/types.js';

export { createFileBackupRepositoriesRepo } from './fileBackup/db/repositories/fileBackupRepositoriesRepo.js';
export type {
  FileBackupRepositoriesRepo,
  CreateFileBackupRepositoryInput,
} from './fileBackup/db/repositories/fileBackupRepositoriesRepo.js';

export { createFileBackupTasksRepo } from './fileBackup/db/repositories/fileBackupTasksRepo.js';
export type {
  FileBackupTasksRepo,
  CreateLocalFolderTaskInput,
  CreateRemoteFolderTaskInput,
  SetFileBackupScheduleInput,
  UpdateFileBackupTaskInput,
} from './fileBackup/db/repositories/fileBackupTasksRepo.js';

export { createFileBackupRunsRepo } from './fileBackup/db/repositories/fileBackupRunsRepo.js';
export type {
  FileBackupRunsRepo,
  CreateFileBackupRunInput,
  RecordBackupSummaryInput,
} from './fileBackup/db/repositories/fileBackupRunsRepo.js';

export { createFileBackupRetentionDeletionsRepo } from './fileBackup/db/repositories/fileBackupRetentionDeletionsRepo.js';
export type {
  FileBackupRetentionDeletionsRepo,
  CreateFileBackupRetentionDeletionInput,
} from './fileBackup/db/repositories/fileBackupRetentionDeletionsRepo.js';

export { createFileBackupMaintenanceRunsRepo } from './fileBackup/db/repositories/fileBackupMaintenanceRunsRepo.js';
export type {
  FileBackupMaintenanceRunsRepo,
  CreateFileBackupMaintenanceRunInput,
} from './fileBackup/db/repositories/fileBackupMaintenanceRunsRepo.js';

export { createFileBackupLogEventsRepo } from './fileBackup/db/repositories/fileBackupLogEventsRepo.js';
export type { FileBackupLogEventsRepo } from './fileBackup/db/repositories/fileBackupLogEventsRepo.js';

export { toResticPath, fromResticPath } from './fileBackup/restic/paths.js';
export * as resticClient from './fileBackup/restic/resticClient.js';
export { RESTIC_HOST, buildForgetArgs } from './fileBackup/restic/resticClient.js';

export { checkRepositoryLock, recoverStaleRepositoryRuns } from './fileBackup/locking/repositoryLock.js';
export type { FileBackupOperationKind, RepositoryLockDeps, RepositoryLockResult } from './fileBackup/locking/repositoryLock.js';

export { createFileBackupRunLogger } from './fileBackup/logging/createFileBackupRunLogger.js';
export type { FileBackupRunLogger } from './fileBackup/logging/createFileBackupRunLogger.js';

export { createFileBackupRepository, exportFileBackupRepositoryKey } from './fileBackup/createFileBackupRepository.js';
export type { CreateFileBackupRepositoryDeps, CreateFileBackupRepositoryResult } from './fileBackup/createFileBackupRepository.js';

export { restoreFileBackupRun, restoreFileBackupFile } from './fileBackup/restoreFileBackup.js';
export type { RestoreFileBackupDeps } from './fileBackup/restoreFileBackup.js';

export { runFileBackupTask } from './fileBackup/orchestrator/runFileBackupTask.js';
export type { RunFileBackupTaskDeps, RunFileBackupTaskResult } from './fileBackup/orchestrator/runFileBackupTask.js';

export { applyFileBackupRetention, resolveFileBackupRetentionPolicy } from './fileBackup/retention/applyFileBackupRetention.js';
export type { FileBackupRetentionPolicy, ApplyFileBackupRetentionDeps } from './fileBackup/retention/applyFileBackupRetention.js';

export { deleteFileBackupRun } from './fileBackup/retention/deleteFileBackupRun.js';
export type { DeleteFileBackupRunDeps } from './fileBackup/retention/deleteFileBackupRun.js';

export { syncRemoteFolder } from './fileBackup/remoteSync/syncRemoteFolder.js';
export type { SyncRemoteFolderAdapter, SyncRemoteFolderResult } from './fileBackup/remoteSync/syncRemoteFolder.js';

export { runFileBackupMaintenance } from './fileBackup/maintenance/runFileBackupMaintenance.js';
export type {
  RunFileBackupMaintenanceDeps,
  RunFileBackupMaintenanceOpts,
  FileBackupMaintenanceOutcome,
} from './fileBackup/maintenance/runFileBackupMaintenance.js';

export { isFileBackupTaskDue } from './fileBackup/scheduler/isFileBackupTaskDue.js';
export { runFileBackupDueTasks } from './fileBackup/scheduler/runFileBackupDueTasks.js';
export type { FileBackupRunDueResult } from './fileBackup/scheduler/runFileBackupDueTasks.js';

// --- Off-site replication (rclone -> Google Drive, SFTP, or FTP) --------
// An opt-in copy layer that runs AFTER a backup; it never touches the
// backup orchestrators or the restic engine. See replication/types.ts and
// db/migrations/0015_add_replication_targets.sql /
// 0017_add_replication_transport_provider.sql.
export * from './replication/types.js';
export { createReplicationTargetsRepo } from './db/repositories/replicationTargetsRepo.js';
export type {
  ReplicationTargetsRepo,
  CreateReplicationTargetInput,
  UpdateReplicationTargetInput,
} from './db/repositories/replicationTargetsRepo.js';
export { createReplicationRunsRepo } from './db/repositories/replicationRunsRepo.js';
export type {
  ReplicationRunsRepo,
  CreateReplicationRunInput,
  FinishReplicationRunInput,
} from './db/repositories/replicationRunsRepo.js';
export * as rcloneClient from './replication/rcloneClient.js';
export { extractTokenBlob, resolveRclonePath } from './replication/rcloneClient.js';
export {
  buildDriveConfig,
  getDriveOAuthClient,
  setDriveOAuthClient,
  clearDriveOAuthClient,
} from './replication/driveOAuthClient.js';
export type { DriveOAuthClient, DriveOAuthClientDeps } from './replication/driveOAuthClient.js';
export { buildRcloneConfigIni, rcloneRemoteSection } from './replication/rcloneConfig.js';
export { replicateTarget, resolveRcloneRemote } from './replication/replicateTarget.js';
export type { ReplicateTargetDeps, ReplicateTargetResult, ReplicateTargetOptions } from './replication/replicateTarget.js';
export { captureSftpHostKeys, formatHostKeyFingerprints } from './replication/sftpHostKeyCapture.js';
export type { SftpHostKeyCaptureResult, SftpHostKeyEntry } from './replication/sftpHostKeyCapture.js';
export { isReplicationDue, listDueReplications } from './replication/replicationDue.js';
export type { ReplicationDueDeps, IsReplicationDueOptions } from './replication/replicationDue.js';
export { runDueReplications } from './replication/runDueReplications.js';
export type { ReplicationRunDueResult } from './replication/runDueReplications.js';
