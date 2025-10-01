import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { ErCounter } from "../target/types/er_counter";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { getClosestValidator,  sendMagicTransaction } from "magic-router-sdk";
import {
  GetCommitmentSignature,
} from "@magicblock-labs/ephemeral-rollups-sdk";


describe("er-counter", () => {
  let provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.erCounter as Program<ErCounter>;

  const SEED_TEST_PDA = "counter";

  const providerEphemeralRollup = new anchor.AnchorProvider(
    new anchor.web3.Connection(process.env.EPHEMERAL_PROVIDER_ENDPOINT || "https://devnet-as.magicblock.app/", {wsEndpoint: process.env.EPHEMERAL_WS_ENDPOINT || "wss://devnet.magicblock.app/"}
    ),
    anchor.Wallet.local()
  );

  const [pda] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from(SEED_TEST_PDA)],
    program.programId
  );

  it("Is initialized!", async () => {
    const tx = await program.methods.initialize().rpc();
    console.log("Your transaction signature", tx);
  });

  it("Initialize counter on Solana", async () => {
    const start = Date.now();

    const txHash = await program.methods.initializeCounter().accountsPartial({
      counter: pda,
      user: provider.wallet.publicKey,
      systemProgram: SystemProgram.programId
    }).signers([provider.wallet.payer]).rpc({ skipPreflight: true });

    const duration = Date.now() - start;
    console.log(`${duration}ms (Base Layer) Initialize txHash: ${txHash}`);
  });

  it("Increase Counter On Solana", async () => {
    const start = Date.now();

    const txHash = await program.methods.increment().accountsPartial({
      counter: pda
    }).rpc();

    const duration = Date.now() - start;
    console.log(`${duration}ms (Base Layer) Increment txHash: ${txHash}`);
  });

  it("Delegate counter to ER", async () => {
    const start = Date.now();
    let tx = await program.methods.delegate().accountsPartial({
      payer: provider.wallet.publicKey,
      pda: pda,
    }).transaction();

    tx.feePayer = provider.wallet.publicKey;
    tx.recentBlockhash = ( await provider.connection.getLatestBlockhash() ).blockhash;
    const txHash = await provider.sendAndConfirm(tx, [], {
      skipPreflight: true,
      commitment: "confirmed"
    });

    const duration = Date.now() - start;
    console.log(`${duration}ms (Base Layer) Delegate txHash: ${txHash}`);
  });

  it("Increase Counter On ER", async () => {
    const start = Date.now();
    let tx = await program.methods.increment().accountsPartial({
      counter: pda
    }).transaction();

    tx.feePayer = providerEphemeralRollup.wallet.publicKey;
    tx.recentBlockhash = ( await providerEphemeralRollup.connection.getLatestBlockhash() ).blockhash;
    tx = await providerEphemeralRollup.wallet.signTransaction(tx);
    const txHash = await providerEphemeralRollup.sendAndConfirm(tx);

    const duration = Date.now() - start;
    console.log(`${duration}ms (ER) Increment txHash: ${txHash}`);
  });

  it("COmmit counter state on ER to SOlana", async () => {
    const start = Date.now();
    let tx = await program.methods.commit().accountsPartial({
      payer: providerEphemeralRollup.wallet.publicKey,
      counter: pda
    }).transaction();

    tx.feePayer = providerEphemeralRollup.wallet.publicKey;
    tx.recentBlockhash = ( await providerEphemeralRollup.connection.getLatestBlockhash() ).blockhash;
    tx = await providerEphemeralRollup.wallet.signTransaction(tx);

    const txHash = await providerEphemeralRollup.sendAndConfirm(tx, [], {
      skipPreflight: true,
    });

    const duration = Date.now() - start;
    console.log(`${duration}ms (ER) Commit txHash: ${txHash}`);

    const comfirmCommitStart = Date.now();
    const txCommitSgn = await GetCommitmentSignature(
      txHash,
      providerEphemeralRollup.connection,
    );

    const commitDuration = Date.now() - comfirmCommitStart;
    console.log(`${commitDuration}ms (Base Layer) Commit txHash: ${txCommitSgn}`);

  });

  it("Increase counter on ER (2)", async () => {
    const start = Date.now();
    let tx = await program.methods
      .increment()
      .accounts({
        counter: pda,
      })
      .transaction();
    tx.feePayer = providerEphemeralRollup.wallet.publicKey;
    tx.recentBlockhash = (
      await providerEphemeralRollup.connection.getLatestBlockhash()
    ).blockhash;
    tx = await providerEphemeralRollup.wallet.signTransaction(tx);
    const txHash = await providerEphemeralRollup.sendAndConfirm(tx);
    const duration = Date.now() - start;
    console.log(`${duration}ms (ER) Increment txHash: ${txHash}`);
  });

  it("Commit and undelegate counter on ER to Solana", async () => {
    const start = Date.now();
    let tx = await program.methods.incrementAndUndelegate().accountsPartial({
      payer: providerEphemeralRollup.wallet.publicKey,
      counter: pda
    }).transaction();

    tx.feePayer = provider.wallet.publicKey;
    tx.recentBlockhash = ( await providerEphemeralRollup.connection.getLatestBlockhash() ).blockhash;
    tx = await providerEphemeralRollup.wallet.signTransaction(tx);

    const txHash = await providerEphemeralRollup.sendAndConfirm(tx);
    const duration = Date.now() - start;
    console.log(`${duration}ms (ER) Undelegate txHash: ${txHash}`);
  })
  
});
