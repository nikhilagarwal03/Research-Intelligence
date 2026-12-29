import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  EvaluationDatasetDetailDto,
  EvaluationDatasetDto,
  EvaluationRunDetailDto,
  EvaluationRunDto,
} from '@research-intelligence/shared';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateEvaluationDatasetDto, StartEvaluationRunDto } from './dto/evaluation.dto';
import { EvaluationService } from './evaluation.service';

@UseGuards(JwtAuthGuard)
@Controller('evaluation')
export class EvaluationController {
  constructor(private readonly evaluationService: EvaluationService) {}

  @Post('datasets')
  async createDataset(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateEvaluationDatasetDto,
  ): Promise<EvaluationDatasetDetailDto> {
    return this.evaluationService.createDataset(user.id, body);
  }

  @Get('datasets')
  async listDatasets(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EvaluationDatasetDto[]> {
    return this.evaluationService.listDatasets(user.id);
  }

  @Get('datasets/:id')
  async getDataset(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<EvaluationDatasetDetailDto> {
    return this.evaluationService.getDatasetDetails(user.id, id);
  }

  @Post('runs')
  async startRun(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: StartEvaluationRunDto,
  ): Promise<EvaluationRunDetailDto> {
    return this.evaluationService.runBenchmark(user.id, body);
  }

  @Get('runs')
  async listRuns(
    @CurrentUser() user: AuthenticatedUser,
    @Query('datasetId') datasetId?: string,
  ): Promise<EvaluationRunDto[]> {
    return this.evaluationService.listRuns(user.id, datasetId);
  }

  @Get('runs/:id')
  async getRun(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<EvaluationRunDetailDto> {
    return this.evaluationService.getRunDetails(user.id, id);
  }

  @Get('compare')
  async compareRuns(
    @CurrentUser() user: AuthenticatedUser,
    @Query('runIds') runIdsParam: string,
  ): Promise<EvaluationRunDto[]> {
    const runIds = (runIdsParam ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    return this.evaluationService.compareRuns(user.id, runIds);
  }
}
